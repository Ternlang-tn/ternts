// Module as programs know it: made, replaced in part, and extended (modules.js); names with ?x; functions that import.
const { Module } = require('module'), path = require('path'), dir = path.join(__dirname, 'modules-own'), at = (n) => path.join(dir, n);
const t = (n, f) => { try { console.log(n, f()); } catch (e) { console.log(n, 'ERR', e.message.split('\n')[0]); } };
t('paths', () => module.paths[0] === __dirname + '/node_modules' && module.paths.at(-1));
t('made', () => { const m = new Module('/x/y.js', module); return [m.id, m.filename, m.loaded, m.path, typeof m._compile, typeof m.load, typeof m.require, module.children.includes(m)].join(); });
t('kinds', () => [module instanceof Module, module.constructor === Module, module.id, require.main === module, require.extensions === Module._extensions]);
t('compile', () => { const m = new Module('/x/y.js'); m.filename = '/x/y.js'; m.paths = Module._nodeModulePaths('/x'); m._compile('module.exports = __filename + 1 + typeof require("fs").readFileSync', '/x/y.js'); return m.exports; });
t('statics', () => [Module.Module === Module, Module._cache === require.cache, Module.isBuiltin('fs'), Module._nodeModulePaths('/a/node_modules/b').join(), Module.wrap('x').length, Module.builtinModules.includes('fs')]);
t('resolve', () => [require.resolve('./b.js', { paths: [dir] }) === at('b.js'), Module.createRequire(at('nope')).resolve('./b.js') === at('b.js'), require.resolve.paths('x')[0] === __dirname + '/node_modules', require.resolve.paths('fs')]);
t('relative', () => Module.createRequire('here/x.js'));
t('no such', () => require(at('nothing')).x || 0);
t('new ending', () => { Module._extensions['.foo'] = (m, f) => m._compile('module.exports = "foo " + __filename.slice(-5)', f); const r = [require(at('q.foo')), require(at('q'))]; delete Module._extensions['.foo']; return r; });
t('wrapped ending', () => { const o = Module._extensions['.js']; let n = 0; Module._extensions['.js'] = (m, f) => { n++; const c = m._compile; m._compile = function (s, g) { return c.call(this, s + ';module.exports = 9', g); }; o(m, f); }; const r = require(at('b.js')); Module._extensions['.js'] = o; delete require.cache[at('b.js')]; return [r, n, typeof require(at('b.js'))]; });
t('_load', () => { const o = Module._load; Module._load = function (r) { return r === 'zzz' ? 7 : o.apply(this, arguments); }; const r = require('zzz'); Module._load = o; return r; });
t('_load defined', () => { const o = Module._load; let n = 0; const put = (value) => Object.defineProperty(Module, '_load', { value, writable: true, enumerable: true, configurable: true }); put(function (...a) { n++; return o.apply(this, a); }); require('fs'); put(o); require('fs'); return n; });
t('_resolveFilename', () => { const o = Module._resolveFilename; Module._resolveFilename = function (r, ...a) { return o.call(this, r === 'yyy' ? 'path' : r, ...a); }; const r = require('yyy') === path; Module._resolveFilename = o; return r; });
t('require', () => { const o = Module.prototype.require; let n = 0; Module.prototype.require = function (id) { n++; return o.call(this, id); }; require('path'); require(at('b.js')); Module.prototype.require = o; require('path'); return n; });
t('no ending', () => require(at('esm/bin')).here);
t('assigned to a member', () => { let v, w; [{ set value(e) { v = e; } }.value, w] = [1, 2]; ({ a: { set z(q) { v += q; } }.z } = { a: 5 }); const o = [{}]; [[o][0][0].k] = [4]; return [v, w, o[0].k]; });
(async () => {
  const f = new Function('m', 'return import(m)'), url = require('url').pathToFileURL(at('z.mjs'));
  console.log('function', (await f('./modules-own/z.mjs')).z, runs); console.log('query', (await import(url.href + '?m=5')).z, (await import('./modules-own/z.mjs?m=6')).z, (await import(url.href)).z, runs);
})();
