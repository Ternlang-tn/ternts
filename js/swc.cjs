// The API of @swc/core, done by ternts: for tools that load SWC (Jest, NestJS's builder, unplugin-swc, swc-loader, ts-node ...).
//   package.json: "@swc/core": "npm:@ternlang/swc-core"
// Reads .swcrc files and options as SWC does. What ternts can't do (SWC plugins, minifying, ES5, the syntax tree) throws an
// error that says so; nothing is left out in silence.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { transpiler } = require('./wasm.cjs');
const { stripJsonc } = require('./tsconfig.cjs');

const DEFAULT_EXTENSIONS = Object.freeze(['.js', '.jsx', '.es6', '.es', '.mjs', '.ts', '.tsx', '.cts', '.mts']);
const TARGETS = ['es2015', 'es2016', 'es2017', 'es2018', 'es2019', 'es2020', 'es2021', 'es2022', 'es2023', 'es2024', 'esnext'];
const isObject = (x) => typeof x === 'object' && x !== null && !Array.isArray(x);
const cannot = (what) => { throw new Error(`ternts in place of @swc/core: ${what}`); };

// ---- configuration
function merged(a, b) {          // b over a, as deep as both are objects
  const out = { ...a };
  for (const k of Object.keys(b)) if (b[k] !== undefined) out[k] = isObject(out[k]) && isObject(b[k]) ? merged(out[k], b[k]) : b[k];
  return out;
}

const matches = (test, file) => [].concat(test).some((t) => t instanceof RegExp ? t.test(file) : new RegExp(t).test(file));
const files = new Map();         // a .swcrc as it was read, by its time of change
function read(file) {
  let stat;
  try { stat = fs.statSync(file); } catch { return null; }
  const had = files.get(file);
  if (had && had.at === stat.mtimeMs && had.size === stat.size) return had.config;
  let config;
  try { config = JSON.parse(stripJsonc(fs.readFileSync(file, 'utf8'))); } catch (e) { throw new Error(`failed to read ${file}: ${e.message}`); }
  files.set(file, { at: stat.mtimeMs, size: stat.size, config });
  return config;
}

// A config whose baseUrl counts from where it was written.
const based = (c, dir) => c.jsc && (typeof c.jsc.baseUrl === 'string' || c.jsc.paths) ? { ...c, jsc: { ...c.jsc, baseUrl: path.resolve(dir, c.jsc.baseUrl || '.') } } : c;

// The options for a file, its .swcrc's below those given; null when that says to leave it alone.
function configured(options, file) {
  const { filename, cwd = process.cwd(), root = cwd, configFile, swcrc = true, ...given } = options;
  let rc = null, dir = cwd;
  if (typeof configFile === 'string') {
    rc = read(path.resolve(cwd, configFile)), dir = path.dirname(path.resolve(cwd, configFile));
    if (!rc) throw new Error(`failed to read config file ${configFile}`);
  } else if (swcrc && configFile !== false && filename) {
    dir = path.dirname(file);
    for (const top = path.resolve(root); ; dir = path.dirname(dir)) {
      rc = read(path.join(dir, '.swcrc'));
      if (rc || dir === top || dir === path.dirname(dir)) break;
    }
  }
  if (rc) {
    const fits = (c) => (c.test === undefined || matches(c.test, file)) && (c.exclude === undefined || !matches(c.exclude, file));
    rc = [].concat(rc).find(fits);
    if (!rc) return null;
    rc = based(rc, dir);
  }
  return merged(rc || {}, based(given, cwd));
}

// ---- SWC's options as ternts takes them: a tsconfig's
function translated(c, file) {
  const jsc = c.jsc || {}, t = jsc.transform || {}, react = t.react || {}, mod = c.module || {}, parser = jsc.parser || {};
  const names = (x) => Object.keys(x || {}).length > 0;
  if (c.env && names(c.env)) cannot('`env` (browserslist targets and polyfills) is not supported; set `jsc.target`');
  if (jsc.experimental && (jsc.experimental.plugins || []).length) cannot('SWC plugins (`jsc.experimental.plugins`) are not supported');
  if (jsc.experimental && jsc.experimental.emitIsolatedDts) cannot('`emitIsolatedDts` is not supported');
  if (c.plugin) cannot('`plugin` is not supported');
  if (c.minify) cannot('`minify` is not supported');
  if (react.refresh) cannot('`transform.react.refresh` is not supported; `ternts serve` has Fast Refresh of its own');
  if (names(t.constModules && t.constModules.globals)) cannot('`transform.constModules` is not supported');
  const g = t.optimizer && t.optimizer.globals;
  if (g && (names(g.vars) || names(g.envs) || names(g.typeofs))) cannot('`transform.optimizer.globals` is not supported');
  const target = String(jsc.target || 'es2015').toLowerCase();           // (SWC's own default is ES5)
  if (!TARGETS.includes(target)) cannot(`target ${target} is not supported; the oldest is es2015`);
  const type = mod.type || 'es6';
  if (type !== 'commonjs' && type !== 'es6' && type !== 'nodenext') cannot(`\`module.type\` ${type} is not supported`);
  if (mod.lazy) cannot('`module.lazy` is not supported');
  const runtime = react.runtime || 'classic';
  const compilerOptions = {
    target: target === 'es2023' || target === 'es2024' ? 'es2022' : target,
    module: type === 'commonjs' ? 'commonjs' : 'esnext',
    esModuleInterop: !mod.noInterop && mod.importInterop !== 'none',
    useDefineForClassFields: t.useDefineForClassFields !== false,
    experimentalDecorators: !!t.legacyDecorator, emitDecoratorMetadata: !!t.decoratorMetadata,
    verbatimModuleSyntax: !!t.verbatimModuleSyntax, strictNullChecks: true,
    alwaysStrict: type === 'commonjs' && mod.strictMode !== false,
    jsx: runtime === 'preserve' ? 'preserve' : runtime === 'classic' ? 'react' : react.development ? 'react-jsxdev' : 'react-jsx',
    jsxImportSource: react.importSource || 'react',
    jsxFactory: react.pragma || 'React.createElement', jsxFragmentFactory: react.pragmaFrag || 'React.Fragment',
  };
  const types = parser.syntax === 'typescript', jsx = (types ? parser.tsx : parser.jsx) || /\.[jt]sx$/.test(file);
  return { compilerOptions, esm: type !== 'commonjs', importMetaCjs: type === 'commonjs' && !mod.preserveImportMeta, jestHoist: !!(t.hidden && t.hidden.jest), ext: types ? (jsx ? '.tsx' : '.ts') : jsx ? '.jsx' : '.js', sourceMaps: c.sourceMaps };
}

// ---- jsc.paths and jsc.baseUrl
const ENDS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.json', '.node', '.d.ts'];
const isFile = (p) => { const s = fs.statSync(p, { throwIfNoEntry: false }); return !!s && s.isFile(); };
// What a path without its ending names: [what to import it as, and in full], or null.
function named(p) {
  if (isFile(p)) { const bare = p.replace(/(\.d)?\.[cm]?tsx?$/, ''); return bare === p ? [p, p] : [path.basename(bare) === 'index' ? path.dirname(bare) : bare, bare + '.js']; }
  if (/\.[cm]?jsx?$/.test(p) && ENDS.slice(0, 4).some((e) => isFile(p.replace(/\.[cm]?jsx?$/, '') + e))) return [p, p];      // ('./a.js' for a.ts)
  const end = ENDS.find((e) => isFile(p + e));
  if (end) return [p, p + (/tsx?$|\.jsx$/.test(end) ? '.js' : end)];
  return ENDS.some((e) => isFile(path.join(p, 'index' + e))) ? [p, path.join(p, 'index.js')] : null;
}

// The file an alias means, as named() gives it. The longest pattern counts, one without a * first.
function aliased(spec, base, paths) {
  let best = null, rest = '';
  for (const k of Object.keys(paths)) {
    const star = k.indexOf('*');
    if (star < 0) { if (k === spec) { best = k; rest = ''; break; } continue; }
    if (spec.length >= k.length - 1 && spec.startsWith(k.slice(0, star)) && spec.endsWith(k.slice(star + 1)) && (best === null || star > best.indexOf('*'))) { best = k; rest = spec.slice(star, spec.length - (k.length - star - 1)); }
  }
  if (best !== null) {
    const to = [].concat(paths[best]).map((t) => path.resolve(base, t.replace('*', () => rest)));
    for (const p of to) { const n = named(p); if (n) return n; }
    if (to.length === 1 && best !== '*') return [to[0], to[0]];           // (as SWC: it may be made later)
  }
  return named(path.resolve(base, spec));
}

// [alias, relative path ...] for the strings in src that are one; ternts changes only those that are imported.
function renames(src, file, c) {
  const { baseUrl, paths = {} } = c.jsc || {};
  if (baseUrl === undefined) return [];
  const full = !!(c.module && c.module.resolveFully), out = [];
  for (const spec of new Set(Array.from(src.matchAll(/(['"])([^'"\n\\]+)\1/g), (m) => m[2]))) {
    if (/^(\.\.?(\/|$)|\/|node:|[a-z]+:\/\/)/.test(spec) || /\s/.test(spec)) continue;
    const to = aliased(spec, baseUrl, paths);
    if (!to) continue;
    const p = path.relative(path.dirname(file), to[full ? 1 : 0]).split(path.sep).join('/');
    out.push(spec, /^\.\.?(\/|$)/.test(p) ? p : './' + p);
  }
  return out;
}

// ---- the API
function transformSync(src, options = {}) {
  if (typeof src !== 'string') { if (Buffer.isBuffer(src)) src = src.toString(); else cannot('transforming a syntax tree is not supported; pass the source'); }
  const file = path.resolve(options.cwd || process.cwd(), options.filename || 'input.js');
  const c = configured(options, file);
  if (c === null) throw new Error(`cannot process file because it's ignored by .swcrc: ${file}`);
  const o = translated(c, file), name = path.basename(file), as = name.replace(/\.[cm]?[jt]sx?$/, '') + o.ext;     // (what the parser is told, not the file's name)
  let r;
  try { r = transpiler({ compilerOptions: o.compilerOptions, jestHoist: o.jestHoist, importMetaCjs: o.importMetaCjs }).transform(src, as, { esm: o.esm, sourceMap: !!o.sourceMaps, rename: renames(src, file, c) }); }
  catch (e) { throw e instanceof SyntaxError && e.message.startsWith(as + ':') ? Object.assign(new SyntaxError((options.filename || name) + e.message.slice(as.length)), { code: 'GenericFailure' }) : e; }
  if (!o.sourceMaps) return { code: r.code };
  const map = { ...r.map, sources: [c.sourceFileName || (options.filename ? options.filename : '<anon>')] };
  delete map.file;
  if (c.sourceRoot) map.sourceRoot = c.sourceRoot;
  if (c.inlineSourcesContent !== false) map.sourcesContent = [src]; else delete map.sourcesContent;
  const json = JSON.stringify(map);
  if (o.sourceMaps !== 'inline') return { code: r.code, map: json };
  return { code: `${r.code}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(json).toString('base64')}` };
}
const transform = async (src, options) => transformSync(src, options);
const from = (file, options = {}) => ({ ...options, filename: options.filename || file });
const transformFileSync = (file, options) => transformSync(fs.readFileSync(file, 'utf8'), from(file, options));
const transformFile = async (file, options) => transformSync(await fs.promises.readFile(file, 'utf8'), from(file, options));

const absent = {};
for (const [what, list] of [['the syntax tree (parse, print)', ['parse', 'parseSync', 'parseFile', 'parseFileSync', 'print', 'printSync']], ['minifying', ['minify', 'minifySync']], ['bundling', ['bundle']], ['analyzing', ['experimental_analyze']]]) {
  for (const k of list) absent[k] = k.endsWith('Sync') ? () => cannot(`${what} is not supported`) : async () => cannot(`${what} is not supported`);
}
const api = { transform, transformSync, transformFile, transformFileSync, ...absent };
class Compiler {}
Object.assign(Compiler.prototype, api);

// (one by one: Node finds the names for `import { transform } from '@swc/core'` by reading this)
exports.transform = transform;
exports.transformSync = transformSync;
exports.transformFile = transformFile;
exports.transformFileSync = transformFileSync;
exports.parse = absent.parse;
exports.parseSync = absent.parseSync;
exports.parseFile = absent.parseFile;
exports.parseFileSync = absent.parseFileSync;
exports.print = absent.print;
exports.printSync = absent.printSync;
exports.minify = absent.minify;
exports.minifySync = absent.minifySync;
exports.bundle = absent.bundle;
exports.experimental_analyze = absent.experimental_analyze;
exports.Compiler = Compiler;
exports.DEFAULT_EXTENSIONS = DEFAULT_EXTENSIONS;
exports.version = '1.15.32';     // the version of @swc/core this follows
exports.plugins = () => cannot('plugins are not supported');
exports.getBinaryMetadata = () => ({ target: undefined });
exports.experimental_newMangleNameCache = () => cannot('minifying is not supported');
exports.__experimental_registerGlobalTraceConfig = () => {};
