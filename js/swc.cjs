// The API of @swc/core, done by ternts: for tools that load SWC (Jest, NestJS's builder, unplugin-swc, swc-loader, ts-node ...).
// Reads .swcrc files and options as SWC does. What ternts can't do (SWC plugins, ES5, the syntax tree) throws an
// error that says so; nothing is left out in silence.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { transpiler, minify: shorter } = require('./wasm.cjs');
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
  return { ...merged(rc || {}, based(given, cwd)), cwd };
}

// ---- env: the newest of ECMAScript's years that every browser named has all the syntax of. (SWC goes by each feature, so it
// may leave a little more as it is.) From which version on they have that of 2015, 2016 ... 2022:
const CHROME = [51, 52, 55, 64, 66, 91, 85, 94], SAFARI = [10, 10.1, 11, 12, 12, 13.1, 14, 16.4], IOS = [10, 10.3, 11, 12, 12, 13.4, 14, 16.4], FIREFOX = [53, 53, 53, 78, 78, 78, 79, 93];
const SINCE = { chrome: CHROME, and_chr: CHROME, android: CHROME, edge: [15, 15, 15, 79, 79, 91, 85, 94], firefox: FIREFOX, and_ff: FIREFOX, safari: SAFARI, ios_saf: IOS, ios: IOS, opera: [38, 39, 42, 51, 53, 77, 71, 80], samsung: [5, 6.2, 6.2, 9.2, 9.2, 16, 14, 17], node: [6.5, 7, 8, 10, 10, 16.9, 15, 16.11] };
const PASSED_OVER = ['op_mini', 'op_mob', 'and_uc', 'and_qq', 'kaios', 'baidu', 'bb'];      // (as SWC does)
const older = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); return x[0] !== y[0] ? x[0] < y[0] : (x[1] || 0) < (y[1] || 0); };
const years = new Map();
function yearOf(env, cwd) {
  const key = JSON.stringify([env, cwd]);
  if (!years.has(key)) years.set(key, foundYear(env, cwd));
  return years.get(key);
}
function foundYear(env, cwd) {
  if (env.mode) cannot('`env.mode` (polyfills from core-js) is not supported; import core-js yourself');
  for (const k of ['include', 'exclude', 'forceAllTransforms']) if (env[k] === true || (env[k] && env[k].length)) cannot(`\`env.${k}\` is not supported`);
  let t = env.targets, list = [];
  if (t && typeof t === 'object' && !Array.isArray(t) && t.browsers) t = t.browsers;
  const dir = env.path || cwd;
  if (t === undefined || t === null || typeof t === 'string' || Array.isArray(t)) {
    const plain = t && [].concat(t).flatMap((q) => q.split(',')).map((q) => /^\s*([a-z_]+)\s+(?:>=\s*)?(\d+(?:\.\d+)*)\s*$/i.exec(q));
    if (plain && plain.every((m) => m && SINCE[m[1].toLowerCase()])) list = plain.map((m) => [m[1], m[2]]);      // (nothing to look up)
    else {
      let bl = null;
      for (const from of [dir, __dirname]) try { bl = bl || require(require.resolve('browserslist', { paths: [from] })); } catch { /* not installed there */ }
      const written = (d) => { for (;; d = path.dirname(d)) { if (fs.existsSync(path.join(d, '.browserslistrc')) || fs.existsSync(path.join(d, 'browserslist'))) return true; try { if (JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')).browserslist) return true; } catch { /* none */ } if (d === path.dirname(d)) return false; } };
      if (!bl && (t || written(path.resolve(dir)))) cannot(`browserslist queries need the browserslist package: npm install -D browserslist`);
      const q = t || (bl && bl.loadConfig({ path: dir }));
      if (q) list = bl(q, { path: dir }).map((x) => x.split(' '));
    }
  } else if (typeof t === 'object') list = Object.entries(t);
  let year = 2022;
  for (const [who, of] of list) {
    const name = who.toLowerCase(), v = name === 'node' && (of === 'current' || of === true) ? process.versions.node : String(of).split('-')[0];
    if (PASSED_OVER.includes(name) || /^(TP|all)$/i.test(v)) continue;
    if (!SINCE[name] || !/^\d/.test(v)) { if (name === 'ie' || name === 'ie_mob') cannot(`\`env.targets\`: ${who} ${of} needs ES5, which is not supported`); cannot(`\`env.targets\`: ${who} ${of} is not known`); }
    const has = SINCE[name].findIndex((from) => older(v, from));
    if (has === 0) cannot(`\`env.targets\`: ${who} ${of} needs ES5, which is not supported`);
    if (has > 0) year = Math.min(year, 2014 + has);
  }
  return 'es' + year;
}

// ---- minifying, and names with values: SWC's options as ternts' minifier takes them (min/min.tn's Ask)
function globals(g) {
  if (!g) return undefined;
  const defs = {}, text = (v) => typeof v === 'string' ? v : JSON.stringify(v);
  for (const [k, v] of Object.entries(g.vars || {})) defs[k] = text(v).trim().startsWith('{') ? `(${text(v)})` : text(v);
  if (Array.isArray(g.envs)) { for (const k of g.envs) if (process.env[k] !== undefined) defs['process.env.' + k] = JSON.stringify(process.env[k]); }
  else for (const [k, v] of Object.entries(g.envs || {})) defs['process.env.' + k] = text(v);
  const kinds = g.typeofs || {};
  return Object.keys(defs).length + Object.keys(kinds).length ? { defs, kinds } : undefined;
}

function asked(o) {
  const all = (x) => isObject(x) ? x : {}, m = all(o.mangle), z = all(o.compress), f = all(o.format), either = (k) => [o, m, z].some((x) => x[k]);
  if (m.props) cannot('`mangle.props` is not supported');
  const comments = f.comments ?? false;
  if (comments !== false && comments !== 'some') cannot("`format.comments` can be false or 'some'");
  const defs = {};
  for (const [k, v] of Object.entries(z.global_defs || {})) defs[k.replace(/^@/, '')] = k[0] === '@' ? String(v) : JSON.stringify(v);
  const listed = (l) => Object.fromEntries((Array.isArray(l) ? l : []).map((k) => [k, true]));
  return {
    rename: !!o.mangle, squeeze: !!o.compress, defs, whole: either('toplevel') || !!m.topLevel, reserved: listed(m.reserved), pure: listed(z.pure_funcs),
    keep_fns: either('keep_fnames') || !!m.keepFnNames, keep_classes: either('keep_classnames') || !!m.keepClassNames, keep_unused: z.unused === false,
    drop_console: !!z.drop_console, keep_debugger: z.drop_debugger === false, no_legal: comments === false, ascii: !!(f.asciiOnly || f.ascii_only),
  };
}

// In a transform `minify: true` alone is about white space; jsc.minify says what else is to be done.
function inTransform(c, o) {
  if (!c.minify && !(o && (o.compress || o.mangle))) return undefined;
  if (!o) return { rename: false, squeeze: false };
  const a = asked(o);
  if (c.jsc.keepClassNames) a.keep_classes = true;
  return a;
}

function minifySync(src, options = {}, extras = {}) {
  if (extras && extras.mangleNameCache) cannot('name caches are not supported');
  const text = typeof src === 'string' || Buffer.isBuffer(src) ? String(src) : Object.values(src).join('\n');
  const { module, sourceMap, inlineSourcesContent, format, ...o } = options, a = { ...asked({ ...o, format, compress: o.compress ?? true, mangle: o.mangle ?? true }), sourceMap: !!sourceMap };
  const likely = module === true || (module !== false && /^[ \t]*(import|export)\b/m.test(text));      // (not said: by what's in it)
  let r;
  try { r = shorter(text, 'input.js', { ...a, module: likely }); }
  catch (e) {
    if (module === true || !likely) throw e;
    r = shorter(text, 'input.js', { ...a, module: false });
  }
  const code = (format && format.preamble ? format.preamble : '') + r.code;
  if (!sourceMap) return { code };
  const first = format && format.preamble ? ';'.repeat(format.preamble.split('\n').length - 1) : '';
  const map = { ...r.map, sources: ['<anon>'], sourcesContent: [text], mappings: first + r.map.mappings };
  delete map.file;
  if (inlineSourcesContent === false) delete map.sourcesContent;
  return { code, map: JSON.stringify(map) };
}
const minify = async (src, options, extras) => minifySync(src, options, extras);

// ---- SWC's options as ternts takes them: a tsconfig's
function translated(c, file) {
  const jsc = c.jsc || {}, t = jsc.transform || {}, react = t.react || {}, mod = c.module || {}, parser = jsc.parser || {};
  const names = (x) => Object.keys(x || {}).length > 0;
  if (c.env && jsc.target) cannot('`env` and `jsc.target` cannot be used together');
  if (jsc.experimental && (jsc.experimental.plugins || []).length) cannot('SWC plugins (`jsc.experimental.plugins`) are not supported');
  if (jsc.experimental && jsc.experimental.emitIsolatedDts) cannot('`emitIsolatedDts` is not supported');
  if (c.plugin) cannot('`plugin` is not supported');
  const refresh = react.refresh && react.development ? { reg: react.refresh.refreshReg, sig: react.refresh.refreshSig } : undefined;   // (as SWC: in development only)
  if (names(t.constModules && t.constModules.globals)) cannot('`transform.constModules` is not supported');
  const target = String(jsc.target || (c.env ? yearOf(c.env, c.cwd) : 'es2015')).toLowerCase();           // (SWC's own default is ES5)
  if (!TARGETS.includes(target)) cannot(`target ${target} is not supported; the oldest is es2015`);
  const type = mod.type || 'es6';
  const wrap = type === 'umd' || type === 'amd' ? { kind: type, globals: mod.globals || {}, id: mod.moduleId || '' } : type === 'commonjs' && mod.lazy ? { kind: 'lazy', every: mod.lazy === true, some: Array.isArray(mod.lazy) ? mod.lazy : [] } : undefined, es = type === 'es6' || type === 'nodenext';
  if (type !== 'commonjs' && !es && !wrap) cannot(`\`module.type\` ${type} is not supported`);
  const runtime = react.runtime || 'classic';
  const compilerOptions = {
    target: target === 'es2023' || target === 'es2024' ? 'es2022' : target,
    module: es ? 'esnext' : 'commonjs',
    esModuleInterop: !mod.noInterop && mod.importInterop !== 'none',
    useDefineForClassFields: t.useDefineForClassFields !== false,
    experimentalDecorators: !!t.legacyDecorator, emitDecoratorMetadata: !!t.decoratorMetadata,
    verbatimModuleSyntax: !!t.verbatimModuleSyntax, strictNullChecks: true,
    alwaysStrict: !es && mod.strictMode !== false,
    jsx: runtime === 'preserve' ? 'preserve' : runtime === 'classic' ? 'react' : react.development ? 'react-jsxdev' : 'react-jsx',
    jsxImportSource: react.importSource || 'react',
    jsxFactory: react.pragma || 'React.createElement', jsxFragmentFactory: react.pragmaFrag || 'React.Fragment',
  };
  const types = parser.syntax === 'typescript', jsx = (types ? parser.tsx : parser.jsx) || /\.[jt]sx$/.test(file);
  return { compilerOptions, esm: es, wrap, keepDynamic: !!mod.ignoreDynamic, unmarked: !es && !!mod.strict, importMetaCjs: (type === 'commonjs' || type === 'amd') && !mod.preserveImportMeta, jestHoist: !!(t.hidden && t.hidden.jest), ext: types ? (jsx ? '.tsx' : '.ts') : jsx ? '.jsx' : '.js', sourceMaps: c.sourceMaps, refresh, defs: globals(t.optimizer && t.optimizer.globals), minify: inTransform(c, jsc.minify) };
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
  try { r = transpiler({ compilerOptions: o.compilerOptions, jestHoist: o.jestHoist, importMetaCjs: o.importMetaCjs, wrap: o.wrap, keepDynamic: o.keepDynamic, unmarked: o.unmarked, defs: o.defs, refresh: o.refresh, minify: o.minify }).transform(src, as, { esm: o.esm, sourceMap: !!o.sourceMaps, rename: renames(src, file, c) }); }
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
for (const [what, list] of [['the syntax tree (parse, print)', ['parse', 'parseSync', 'parseFile', 'parseFileSync', 'print', 'printSync']], ['bundling', ['bundle']], ['analyzing', ['experimental_analyze']]]) {
  for (const k of list) absent[k] = k.endsWith('Sync') ? () => cannot(`${what} is not supported`) : async () => cannot(`${what} is not supported`);
}
const api = { transform, transformSync, transformFile, transformFileSync, minify, minifySync, ...absent };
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
exports.minify = minify;
exports.minifySync = minifySync;
exports.bundle = absent.bundle;
exports.experimental_analyze = absent.experimental_analyze;
exports.Compiler = Compiler;
exports.DEFAULT_EXTENSIONS = DEFAULT_EXTENSIONS;
exports.version = '1.15.32';     // the version of @swc/core this follows
exports.plugins = () => cannot('plugins are not supported');
exports.getBinaryMetadata = () => ({ target: undefined });
exports.experimental_newMangleNameCache = () => cannot('name caches are not supported');
exports.__experimental_registerGlobalTraceConfig = () => {};
