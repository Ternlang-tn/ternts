// The API of @swc/core, done by ternts: for tools that load SWC (Jest, NestJS's builder, unplugin-swc, swc-loader, ts-node ...).
// Reads .swcrc files and options as SWC does. What ternts can't do (SWC's compiled plugins, ES5) throws an
// error that says so; nothing is left out in silence.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { transpiler, minify: shorten } = require('./wasm.cjs');
const { stripJsonc } = require('./tsconfig.cjs');

const DEFAULT_EXTENSIONS = Object.freeze(['.js', '.jsx', '.es6', '.es', '.mjs', '.ts', '.tsx', '.cts', '.mts']);
const TARGETS = ['es3', 'es5', 'es2015', 'es2016', 'es2017', 'es2018', 'es2019', 'es2020', 'es2021', 'es2022', 'es2023', 'es2024', 'esnext'];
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
const OF_CORE = /^(es|esnext|web)\./;               // (in `env.include` and `env.exclude`: a module of core-js, not a syntax)
// [browser, version] ... that `env.targets`, or browserslist, names
function browsers(env, cwd) {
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
  return list;
}
// What core-js has that these browsers don't: `env.mode`
function cores(env, cwd) {
  const { mode, coreJs = '3', shippedProposals, include = [], exclude = [], skip = [] } = env;
  if (mode !== 'usage' && mode !== 'entry') cannot("`env.mode` must be 'usage' or 'entry'");
  let compat = null;
  for (const from of [env.path || cwd, cwd, __dirname]) try { compat = compat || { list: require(require.resolve('core-js-compat', { paths: [from] })), entries: require(require.resolve('core-js-compat/entries', { paths: [from] })) }; } catch { /* not installed there */ }
  if (!compat) cannot('`env.mode` needs the core-js-compat package: npm install -D core-js-compat');
  if (!/^3(\.|$)/.test(String(coreJs))) cannot(`\`env.coreJs\` ${coreJs} is not supported; 3 is`);
  const targets = {}, list = browsers(env, cwd);
  for (const [who, of] of list) {
    const name = who.toLowerCase(), v = name === 'node' && (of === 'current' || of === true) ? process.versions.node : String(of).split('-')[0];
    if (/^\d/.test(v) && !PASSED_OVER.includes(name) && (!targets[name] || older(v, targets[name]))) targets[name] = v;
  }
  const version = /\./.test(coreJs) ? String(coreJs) : '3.0';
  return { mode, entries: compat.entries, needed: compat.list({ ...(list.length ? { targets } : {}), version }).list, level: shippedProposals ? 'actual' : 'stable', include: include.filter((x) => OF_CORE.test(x)), exclude: [...exclude.filter((x) => typeof x !== 'string' || OF_CORE.test(x)), ...skip] };
}
function foundYear(env, cwd) {
  for (const k of ['include', 'exclude']) if (env[k] === true || (env[k] && env[k].length && !(env.mode && env[k].every((x) => OF_CORE.test(x))))) cannot(`\`env.${k}\` is not supported`);
  if (env.forceAllTransforms) return 'es5';
  const list = browsers(env, cwd);
  let year = 2022;
  for (const [who, of] of list) {
    const name = who.toLowerCase(), v = name === 'node' && (of === 'current' || of === true) ? process.versions.node : String(of).split('-')[0];
    if (PASSED_OVER.includes(name) || /^(TP|all)$/i.test(v)) continue;
    if (name === 'ie' || name === 'ie_mob') return 'es5';
    if (!SINCE[name] || !/^\d/.test(v)) cannot(`\`env.targets\`: ${who} ${of} is not known`);
    const has = SINCE[name].findIndex((from) => older(v, from));
    if (has === 0) return 'es5';
    if (has > 0) year = Math.min(year, 2014 + has);
  }
  return 'es' + year;
}

// ---- names with values: `optimizer.globals`
function globals(g) {
  if (!g) return undefined;
  const defs = {}, text = (v) => typeof v === 'string' ? v : JSON.stringify(v);
  for (const [k, v] of Object.entries(g.vars || {})) defs[k] = text(v).trim().startsWith('{') ? `(${text(v)})` : text(v);
  if (Array.isArray(g.envs)) { for (const k of g.envs) if (process.env[k] !== undefined) defs['process.env.' + k] = JSON.stringify(process.env[k]); }
  else for (const [k, v] of Object.entries(g.envs || {})) defs['process.env.' + k] = text(v);
  const kinds = g.typeofs || {};
  return Object.keys(defs).length + Object.keys(kinds).length ? { defs, kinds } : undefined;
}

// `/// <amd-module name="x"/>` among the comments a file begins with
function amdName(src) {
  const top = /^(?:\s+|\/\/.*|\/\*[^]*?\*\/)*/.exec(src)[0];
  return [...top.matchAll(/^\s*\/\/\/\s*<amd-module\s+name\s*=\s*(["'])(.*?)\1/gm)].map((m) => m[2]).pop() || '';
}

// What the file is read as: SWC goes by its name when `jsc.parser` doesn't say.
function parserOf(c, file) {
  const parser = (c.jsc && c.jsc.parser) || {}, types = parser.syntax ? parser.syntax === 'typescript' : /\.[cm]?tsx?$/.test(file);
  return { types, jsx: !!(types ? parser.tsx : parser.jsx) || /\.[jt]sx$/.test(file), decorators: !!parser.decorators };
}

// ---- SWC's options as ternts takes them: a tsconfig's
function translated(c, file, src) {
  const jsc = c.jsc || {}, t = jsc.transform || {}, react = t.react || {}, mod = c.module || {};
  if (c.env && jsc.target) cannot('`env` and `jsc.target` cannot be used together');
  if (jsc.experimental && (jsc.experimental.plugins || []).length) cannot('SWC plugins (`jsc.experimental.plugins`) are not supported');
  if (c.plugin) cannot('`plugin` is not supported');
  const refresh = react.refresh && react.development ? { reg: react.refresh.refreshReg, sig: react.refresh.refreshSig } : undefined;   // (as SWC: in development only)
  const target = String(jsc.target || (c.env ? yearOf(c.env, c.cwd) : 'es5')).toLowerCase(), five = target === 'es5' || target === 'es3';
  if (!TARGETS.includes(target)) cannot(`target ${target} is not supported`);
  const type = mod.type || 'es6';
  if (!['commonjs', 'es6', 'nodenext', 'umd', 'amd', 'systemjs'].includes(type)) cannot(`\`module.type\` ${type} is not supported`);
  const esm = type === 'es6' || type === 'nodenext' || type === 'systemjs', script = c.isModule !== undefined && c.isModule !== true;
  if (mod.lazy && type !== 'commonjs') cannot('`module.lazy` is for `module.type` commonjs');
  const late = mod.lazy && !script ? Array.isArray(mod.lazy) ? (from) => mod.lazy.includes(from) : (from) => !from.startsWith('.') : null;
  const runtime = react.runtime || 'classic';
  const compilerOptions = {
    target: five ? 'es2015' : target === 'es2023' || target === 'es2024' ? 'es2022' : target,
    module: esm ? 'esnext' : 'commonjs',
    esModuleInterop: !mod.noInterop && mod.importInterop !== 'none',
    useDefineForClassFields: t.useDefineForClassFields !== false && !jsc.loose && !(jsc.assumptions && jsc.assumptions.setPublicClassFields),
    experimentalDecorators: !!t.legacyDecorator, emitDecoratorMetadata: !!t.decoratorMetadata,
    verbatimModuleSyntax: !!t.verbatimModuleSyntax, strictNullChecks: true,
    alwaysStrict: !esm && mod.strictMode !== false,
    jsx: runtime === 'preserve' ? 'preserve' : runtime === 'classic' ? 'react' : react.development ? 'react-jsxdev' : 'react-jsx',
    jsxImportSource: react.importSource || 'react',
    jsxFactory: react.pragma || 'React.createElement', jsxFragmentFactory: react.pragmaFrag || 'React.Fragment',
  };
  const { types, jsx } = parserOf(c, file);
  const wrap = script ? undefined : type === 'umd' ? { kind: 1, name: path.parse(file).name, globals: mod.globals || {} } : type === 'amd' ? { kind: 2, id: mod.moduleId || amdName(src) } : undefined;
  const system = type === 'systemjs' && !script ? { jsx, keepDynamic: !!mod.ignoreDynamic, keepMeta: !!mod.preserveImportMeta } : null;
  return { compilerOptions, esm, wrap, system, late, five, jsx, keepDynamic: type === 'umd' || !!mod.ignoreDynamic, importMetaCjs: (type === 'commonjs' || type === 'amd') && !mod.preserveImportMeta, jestHoist: !!(t.hidden && t.hidden.jest), ext: types ? (jsx ? '.tsx' : '.ts') : jsx ? '.jsx' : '.js', sourceMaps: c.sourceMaps, refresh, defs: globals(t.optimizer && t.optimizer.globals) };
}

// ---- minifying: SWC's options as min/min.tn's Ask
const FLAGS = 'expression ie8 arguments arrows booleans booleans_as_integers collapse_vars comparisons computed_props conditionals const_to_let dead_code defaults directives ecma evaluate hoist_funs hoist_props hoist_vars if_return inline join_vars keep_fargs keep_infinity loops module negate_iife passes properties pure_getters reduce_funcs reduce_vars sequences side_effects switches typeofs unsafe unsafe_arrows unsafe_comps unsafe_function unsafe_hoist_global_objects_alias unsafe_hoist_static_method_alias unsafe_math unsafe_methods unsafe_passes unsafe_proto unsafe_regexp unsafe_symbols unsafe_undefined'.split(' ');
const KNOWN = {               // (what only says how hard to try, or how it should look, changes nothing here)
  '': ['compress', 'mangle', 'format', 'output', 'ecma', 'keep_classnames', 'keep_fnames', 'module', 'safari10', 'toplevel', 'sourceMap', 'extractComments', 'outputPath', 'inlineSourcesContent', 'emitSourceMapColumns', 'emitSourceMapScopes'],
  'compress.': [...FLAGS, 'drop_console', 'drop_debugger', 'global_defs', 'keep_classnames', 'keep_fnames', 'pure_funcs', 'top_retain', 'toplevel', 'unused'],
  'mangle.': ['props', 'topLevel', 'toplevel', 'keepClassNames', 'keep_classnames', 'keepFnNames', 'keep_fnames', 'keepPrivateProps', 'keep_private_props', 'ie8', 'safari10', 'reserved'],
};
function known(o, where) {
  for (const k of Object.keys(o)) if (o[k] !== undefined && !KNOWN[where].includes(k)) cannot(`\`${where}${k}\` is not an option of \`minify\``);
  return o;
}
const part = (x, where, on) => x === undefined || x === null ? (on ? {} : null) : x === true ? {} : x === false ? null : isObject(x) ? known(x, where) : cannot(`\`${where.slice(0, -1)}\` must be a boolean or an object`);
const setOf = (x, what) => Object.fromEntries((x === undefined || x === null ? [] : Array.isArray(x) ? x : cannot(`\`${what}\` must be a list of names`)).map((k) => [k, true]));
const either = (a, ...names) => { for (const n of names) if (a && a[n] !== undefined && a[n] !== null) return a[n]; };

// Which comments, as SWC says it: a test for their text, or how many (Ask.comments).
function which(x, what) {
  if (x === undefined || x === null || x === false) return 0;
  if (x === 'some' || (x === true && what === 'extractComments')) return 1;
  if (x === 'all' || x === true) return 2;
  if (isObject(x) && typeof x.regex === 'string') return new RegExp(x.regex);
  return cannot(`\`${what}\` must be a boolean, 'some', 'all' or { regex }`);
}
// SWC tests what is between the comment's marks.
const inside = (text) => text.startsWith('//') ? text.slice(2) : text.slice(2, -2);
const licence = (text) => /^\/\*!|@lic|@preserve|@copyright|@cc_on/.test(text);
// All that could be a comment of src and fits: min.tn keeps those that are one.
function fitting(src, test) {
  const only = {};
  for (let i = src.indexOf('/'); i >= 0; i = src.indexOf('/', i + 1)) {
    const line = src[i + 1] === '/';
    if (!line && src[i + 1] !== '*') continue;
    let end = line ? src.slice(i).search(/[\n\r\u2028\u2029]/) : src.indexOf('*/', i + 2);
    end = end < 0 ? src.length : line ? i + end : end + 2;
    const text = src.slice(i, end);
    if (test.test(inside(text))) only[text] = true;
  }
  return only;
}

// `mangle.props`: which names in src are to go, for props.tn (with those that a cache has for them). Never those of the
// language's own objects; so there has to be a pattern, as nothing here knows the browser's.
let builtin = null;
const PROPS = ['reserved', 'undeclared', 'builtins', 'keep_quoted', 'keepQuoted', 'debug', 'regex'];
function shortened(props, src, cache) {
  if (!props) return {};
  if (!isObject(props)) cannot('`mangle.props` must be an object');
  for (const k of Object.keys(props)) if (!PROPS.includes(k)) cannot(`\`mangle.props.${k}\` is not an option of \`minify\``);
  const { regex } = props;
  if (!regex) cannot('`mangle.props` needs a `regex`: which properties are the program\'s own cannot be told without');
  if (props.debug) cannot('`mangle.props.debug` is not supported');
  const test = regex instanceof RegExp ? new RegExp(regex.source, regex.flags.replace(/[gy]/g, '')) : new RegExp(typeof regex === 'string' ? regex : regex.source || cannot('`mangle.props.regex` must be a pattern'));
  if (!builtin) {
    builtin = new Set(['constructor', 'prototype', 'default', '__esModule']);
    for (const k of Object.getOwnPropertyNames(globalThis)) {
      builtin.add(k);
      const v = /^[A-Z]/.test(k) || k === 'console' || k === 'globalThis' ? globalThis[k] : null;
      for (const o of [v, v && v.prototype]) if (o && (typeof o === 'object' || typeof o === 'function')) for (const x of Object.getOwnPropertyNames(o)) builtin.add(x);
    }
  }
  const kept = new Set(props.reserved || []), quoted = props.keep_quoted || props.keepQuoted ? new Set(Array.from(src.matchAll(/(["'])([\w$]+)\1/g), (m) => m[2])) : null, out = {};
  for (const [k] of src.matchAll(/[\p{ID_Start}$_][\p{ID_Continue}$]*/gu)) if (!(k in out) && test.test(k) && !kept.has(k) && !(quoted && quoted.has(k)) && (props.builtins || !builtin.has(k))) out[k] = (cache && cache[k]) || '';
  // (what the cache gave to others is taken here too)
  if (cache) for (const k in cache) out[k] = cache[k];
  return out;
}

// always: minify() itself, which compresses and mangles unless told not to; in `jsc.minify` both are to be asked for.
function asked(m, src, always, cache) {
  known(m, '');
  const compress = part(m.compress, 'compress.', always), mangle = part(m.mangle, 'mangle.', always), format = m.format || m.output || {};
  if (mangle && mangle.ie8) cannot('`mangle.ie8` is not supported');
  const defs = {};
  for (const [k, v] of Object.entries(either(compress, 'global_defs') || {})) {
    if (v === undefined) continue;
    if (k.startsWith('@')) { if (typeof v !== 'string') cannot(`\`global_defs\`: ${k} must be JavaScript in a string`); defs[k.slice(1)] = v; } else defs[k] = JSON.stringify(v);
  }
  const keep = (...names) => !!(m[names[names.length - 1]] || either(compress, ...names) || either(mangle, ...names));
  const top = either(compress, 'toplevel') ?? m.toplevel, names = either(mangle, 'toplevel', 'topLevel') ?? m.toplevel;
  const comments = which(format.comments, 'format.comments');
  return {
    rename: !!mangle, squeeze: !!compress,
    whole: !!top, keep_top: top === false, top_names: names === undefined || names === null ? 0 : names ? 1 : -1,
    defs, keep_fns: keep('keepFnNames', 'keep_fnames'), keep_classes: keep('keepClassNames', 'keep_classnames'),
    keep_unused: either(compress, 'unused') === false, keep_debugger: either(compress, 'drop_debugger') === false, drop_console: !!either(compress, 'drop_console'),
    reserved: setOf(either(mangle, 'reserved'), 'mangle.reserved'), pure: setOf(either(compress, 'pure_funcs'), 'compress.pure_funcs'),
    retain: setOf([].concat(either(compress, 'top_retain') || []), 'compress.top_retain'),
    comments: comments instanceof RegExp ? 0 : comments, only: comments instanceof RegExp ? fitting(src, comments) : {},
    props: shortened(mangle && mangle.props, src, cache), ascii: !!either(format, 'asciiOnly', 'ascii_only'),
  };
}

// The Ask for transform(); null when nothing is to be minified. As SWC: a module's top level is always its own.
function askedOf(c, src) {
  const m = c.jsc && c.jsc.minify;
  if (c.minify !== undefined && c.minify !== null && typeof c.minify !== 'boolean') cannot('`minify` must be a boolean here; the options go into `jsc.minify`');
  if (m !== undefined && m !== null && !isObject(m)) cannot('`jsc.minify` must be an object');
  if (!c.minify && !(m && (m.compress || m.mangle))) return null;       // (with these but no `minify`, SWC sets the result out in lines; here it is short)
  const script = c.isModule !== undefined && c.isModule !== true;
  const ask = m ? asked(m, src, false) : { rename: false, squeeze: false, comments: 1 };
  if (c.jsc && c.jsc.keepClassNames) ask.keep_classes = true;
  return script ? { ...ask, guess: true } : { ...ask, whole: true, keep_top: false, top_names: 1 };
}

function minifySync(src, options = {}, extras = {}) {
  let name = '<anon>';
  if (Buffer.isBuffer(src)) src = src.toString();
  else if (isObject(src)) {
    const all = Object.entries(src);
    if (all.length !== 1) cannot('`minify` takes one file at a time');
    [[name, src]] = all;
  }
  if (typeof src !== 'string') cannot('`minify` takes the source, or { name: source }');
  const o = options || {}, cache = (extras && extras.mangleNameCache) || null;
  if (cache && !(cache instanceof NameCache)) cannot('`mangleNameCache` must come from `experimental_newMangleNameCache()`');
  const ask = asked(o, src, true, cache && cache.props), take = which(o.extractComments, 'extractComments'), format = o.format || o.output || {};
  if (o.sourceMap && o.sourceMap !== true) cannot('`sourceMap` must be a boolean');
  if (![undefined, null, true, false, 'unknown'].includes(o.module)) cannot("`module` must be a boolean or 'unknown'");
  let r;
  try { r = shorten(src, name, { ...ask, module: o.module === true, guess: o.module === 'unknown', list: take !== 0, sourceMap: !!o.sourceMap }); }
  catch (e) { throw e instanceof SyntaxError ? Object.assign(e, { code: 'GenericFailure' }) : e; }
  if (cache) Object.assign(cache.props, r.props);
  const head = format.preamble ? String(format.preamble).replace(/\n?$/, '\n') : '', bang = head && /^#!.*\n?/.exec(r.code);
  const out = { code: head ? (bang ? bang[0] + head + r.code.slice(bang[0].length) : head + r.code) : r.code };
  if (o.sourceMap) out.map = JSON.stringify({ version: 3, sources: [name], ...(o.inlineSourcesContent === false ? {} : { sourcesContent: [src] }), names: r.map.names, mappings: ';'.repeat(head.split('\n').length - 1) + r.map.mappings });
  if (take !== 0) out.extractedComments = r.comments.filter((t) => take === 2 || (take === 1 ? licence(t) : take.test(inside(t))));
  return out;
}
// Names that several calls of minify() share: of properties. (Names of variables stay in their file.)
class NameCache { constructor() { Object.defineProperty(this, 'props', { value: {} }); } }
const minify = async (src, options, extras) => minifySync(src, options, extras);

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

// ---- the syntax tree
// What a tree was read from, for its source map: held as SWC holds it, out of sight of JSON.
const ORIGIN = Symbol('ternts.programSource');
const text = (src, what) => typeof src === 'string' ? src : Buffer.isBuffer(src) ? src.toString() : cannot(`\`${what}\` takes the source as a string`);
function parseSync(source, options) {
  const src = text(source, 'parse').replace(/^\ufeff/, ''), o = { syntax: 'ecmascript', ...options }, kind = o.isModule ?? true;
  if (o.syntax !== 'ecmascript' && o.syntax !== 'typescript') cannot(`\`syntax\` must be 'ecmascript' or 'typescript', not ${JSON.stringify(o.syntax)}`);
  if (![true, false, 'unknown', 'commonjs'].includes(kind)) cannot("`isModule` must be a boolean, 'unknown' or 'commonjs'");
  return Object.defineProperty(require('./ast.cjs').parse(src, o, kind), ORIGIN, { value: { src } });
}
const parse = async (src, options) => parseSync(src, options);
const parseFileSync = (file, options) => parseSync(fs.readFileSync(file, 'utf8'), options);
const parseFile = async (file, options) => parseSync(await fs.promises.readFile(file, 'utf8'), options);

const inlined = (code, json) => `${code}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(json).toString('base64')}`;
function printSync(program, options) {
  const o = options || {}, origin = program && program[ORIGIN], short = !!o.minify;
  for (const k of Object.keys(o)) if (!PRINTING.includes(k)) cannot(`\`${k}\` is not an option of \`print\``);
  if (o.sourceMaps && !origin) cannot('`print` can make a source map only of a tree that `parse` gave');
  const r = require('./print.cjs').print(program, o.sourceMaps ? origin.src : undefined, short);
  if (!o.sourceMaps) return { code: r.code, diagnostics: [] };
  const json = JSON.stringify({ version: 3, sources: [o.filename || ''], ...(o.inlineSourcesContent === false ? {} : { sourcesContent: [origin.src] }), names: [], mappings: r.mappings });
  return o.sourceMaps === 'inline' ? { code: inlined(r.code, json), diagnostics: [] } : { code: r.code, map: json, diagnostics: [] };
}
const PRINTING = ['cwd', 'filename', 'sourceFileName', 'sourceRoot', 'sourceMaps', 'inlineSourcesContent', 'outputPath', 'minify', 'jsc', 'module', 'env', 'isModule', 'swcrc', 'configFile', 'root', 'rootMode', 'envName', 'script', '$schema'];
const print = async (program, options) => printSync(program, options);

// The .d.ts, where SWC has it: in `output`
function declared(src, c, file, shown) {
  const { types, jsx, decorators } = parserOf(c, file);
  if (!types) return {};
  const { code, errors } = require('./dts.cjs').dts(src, { tsx: jsx, decorators });
  if (errors.length) throw Object.assign(new Error(errors.map((e) => `${shown}:${e.line}:${e.column}: TS${e.code}: ${e.text}`).join('\n')), { code: 'GenericFailure' });
  return { output: JSON.stringify({ __swc_isolated_declarations__: code }) };
}

// ---- the API
function transformSync(input, options = {}) {
  const { plugin } = options || {};
  if (plugin) {
    const { plugin: _, ...rest } = options, file = path.resolve(options.cwd || process.cwd(), options.filename || 'input.js'), c = configured(rest, file);
    if (c === null) throw new Error(`cannot process file because it's ignored by .swcrc: ${file}`);
    const { types, jsx, decorators } = parserOf(c, file), own = isObject(input) && !Buffer.isBuffer(input);
    const tree = own ? input : parseSync(input, { syntax: types ? 'typescript' : 'ecmascript', tsx: jsx, jsx, decorators, isModule: c.isModule }), made = plugin(tree);
    if (!isObject(made)) cannot('a `plugin` must return the program');
    if (!made[ORIGIN] && tree[ORIGIN]) Object.defineProperty(made, ORIGIN, { value: tree[ORIGIN] });
    return transformSync(made, rest);
  }
  let src = input, origin = null, steps = null;
  if (typeof src !== 'string') {
    if (Buffer.isBuffer(src)) src = src.toString();
    else if (isObject(src)) {
      origin = src[ORIGIN];
      ({ code: src, mappings: steps } = require('./print.cjs').print(src, origin && origin.src));
    } else cannot('`transform` takes the source or its syntax tree');
  }
  const file = path.resolve(options.cwd || process.cwd(), options.filename || 'input.js');
  const c = configured(options, file);
  if (c === null) throw new Error(`cannot process file because it's ignored by .swcrc: ${file}`);
  if (isObject(input) && !origin && c.sourceMaps) cannot('there can be a source map only of a tree that `parse` gave');
  const given = src, o = translated(c, file, origin ? origin.src : src), name = path.basename(file), as = name.replace(/\.[cm]?[jt]sx?$/, '') + o.ext;     // (what the parser is told, not the file's name)
  const ask = askedOf(c, src), globals = c.jsc && c.jsc.transform && c.jsc.transform.constModules && c.jsc.transform.constModules.globals;
  if ((globals && Object.keys(globals).length) || (c.env && c.env.mode)) {
    const { types, decorators } = parserOf(c, file), { through } = require('./print.cjs');
    const m = require('./early.cjs').early(src, { syntax: types ? 'typescript' : 'ecmascript', tsx: o.jsx, jsx: o.jsx, decorators, isModule: c.isModule ?? true }, { globals, cores: c.env && c.env.mode ? cores(c.env, c.cwd) : null, refuse: cannot, sourceMap: !!c.sourceMaps });
    if (m) { origin = origin || { src }; steps = steps === null ? m.mappings : m.mappings === null ? null : through(m.mappings, steps); src = m.code; }
  }
  let r;
  try { r = transpiler({ compilerOptions: o.compilerOptions, jestHoist: o.jestHoist, importMetaCjs: o.importMetaCjs, wrap: o.wrap, keepDynamic: o.keepDynamic, defs: o.defs, refresh: o.refresh, minify: o.system || o.late || o.five ? null : ask }).transform(src, as, { esm: o.esm, sourceMap: !!o.sourceMaps, rename: renames(src, file, c) }); }
  catch (e) { throw e instanceof SyntaxError && e.message.startsWith(as + ':') ? Object.assign(new SyntaxError((options.filename || name) + e.message.slice(as.length)), { code: 'GenericFailure' }) : e; }
  if (o.system || o.late || o.five) {             // (made of what ternts wrote, and only then written short)
    const become = (m) => { r = { code: m.code, map: o.sourceMaps ? { ...r.map, mappings: m.mappings } : null }; }, was = () => o.sourceMaps ? r.map.mappings : null;
    if (o.system) become(require('./system.cjs').system(r.code, was(), o.system));
    else if (o.late) become(require('./lazy.cjs').lazy(r.code, was(), o.late, new Set(Array.from(src.matchAll(/([\w$]+)\s*=\s*require\s*\(/g), (x) => x[1])), o.jsx));
    const module = o.esm && !o.system && c.isModule !== false && c.isModule !== 'commonjs';
    if (o.five) become(require('./es5.cjs').es5(r.code, was(), { jsx: o.jsx, module: module && c.isModule === 'unknown' ? 'unknown' : module }));
    if (ask) {
      const least = shorten(r.code, as, { ...ask, ...(o.system || o.late ? { whole: false, guess: false } : { guess: !module || c.isModule === 'unknown' }), module, old: o.five, ...(o.five && ask.keep_classes ? { keep_fns: true } : {}), sourceMap: !!o.sourceMaps });
      r = { code: least.code, map: o.sourceMaps ? { ...r.map, names: least.map.names, mappings: require('./print.cjs').through(least.map.mappings, r.map.mappings) } : null };
    }
  }
  const more = c.jsc && c.jsc.experimental && c.jsc.experimental.emitIsolatedDts ? declared(given, c, file, options.filename || name) : {};
  const before = ask && c.jsc && c.jsc.minify && c.jsc.minify.format && c.jsc.minify.format.preamble;
  if (before) { const lines = `${before}`.replace(/\n?$/, '\n'); r = { code: lines + r.code, map: r.map && { ...r.map, mappings: ';'.repeat(lines.split('\n').length - 1) + r.map.mappings } }; }
  if (!o.sourceMaps) return { code: r.code, ...more };
  const map = { ...r.map, ...(steps === null ? {} : { mappings: require('./print.cjs').through(r.map.mappings, steps) }), sources: [c.sourceFileName || (options.filename ? options.filename : '<anon>')] };
  delete map.file;
  if (c.sourceRoot) map.sourceRoot = c.sourceRoot;
  if (c.inlineSourcesContent !== false) map.sourcesContent = [origin ? origin.src : src]; else delete map.sourcesContent;
  const json = JSON.stringify(map);
  if (o.sourceMaps !== 'inline') return { code: r.code, map: json, ...more };
  return { code: inlined(r.code, json), ...more };
}
const transform = async (src, options) => transformSync(src, options);
const from = (file, options = {}) => ({ ...options, filename: options.filename || file });
const transformFileSync = (file, options) => transformSync(fs.readFileSync(file, 'utf8'), from(file, options));
const transformFile = async (file, options) => transformSync(await fs.promises.readFile(file, 'utf8'), from(file, options));

const absent = {};
for (const [what, list] of [['bundling', ['bundle']], ['analyzing', ['experimental_analyze']]]) {
  for (const k of list) absent[k] = k.endsWith('Sync') ? () => cannot(`${what} is not supported`) : async () => cannot(`${what} is not supported`);
}
const api = { minify, minifySync, transform, transformSync, transformFile, transformFileSync, parse, parseSync, parseFile, parseFileSync, print, printSync, ...absent };
class Compiler {}
Object.assign(Compiler.prototype, api);

// (one by one: Node finds the names for `import { transform } from '@swc/core'` by reading this)
exports.transform = transform;
exports.transformSync = transformSync;
exports.transformFile = transformFile;
exports.transformFileSync = transformFileSync;
exports.parse = parse;
exports.parseSync = parseSync;
exports.parseFile = parseFile;
exports.parseFileSync = parseFileSync;
exports.print = print;
exports.printSync = printSync;
exports.minify = minify;
exports.minifySync = minifySync;
exports.bundle = absent.bundle;
exports.experimental_analyze = absent.experimental_analyze;
exports.Compiler = Compiler;
exports.DEFAULT_EXTENSIONS = DEFAULT_EXTENSIONS;
exports.version = '1.15.32';     // the version of @swc/core this follows
exports.plugins = (list) => (program) => list.reduce((m, one) => one(m), program);
exports.getBinaryMetadata = () => ({ target: undefined });
exports.experimental_newMangleNameCache = () => new NameCache();
exports.__experimental_registerGlobalTraceConfig = () => {};
