// module.register and module.registerHooks (loaders.js).
const { register, registerHooks, createRequire } = require('module'), { MessageChannel } = require('worker_threads'), { pathToFileURL } = require('url'), path = require('path');
const dir = __dirname + '/loader-hooks/', t = async (n, f) => { try { console.log(n, await f()); } catch (e) { console.log(n, 'ERR', e.name, e.code, e.message.split('\n')[0].replaceAll(__dirname, '')); } };
(async () => {
  await t('none yet', () => import('virtual:a')); await t('missing', () => import('./loader-hooks/not.mjs')); await t('missing package', () => import('not-there/x'));
  let log = []; const h = registerHooks({
    resolve(id, c, next) { log.push('r ' + id.split('/').pop() + ' ' + c.conditions.includes('import')); if (id === 'made') return { url: 'made:x', format: 'commonjs', shortCircuit: true }; if (id === 'bad') return 5; if (id === 'short') return { url: 'file:///x' }; return next(id, c); },
    load(url, c, next) { if (url === 'made:x') return { format: 'commonjs', source: 'module.exports = "made"', shortCircuit: true }; const r = next(url, c); log.push('l ' + url.split('/').pop() + ' ' + r.format + ' ' + (r.source == null ? 'none' : typeof String(r.source))); if (url.endsWith('common.cjs')) return { ...r, source: String(r.source).replace('before', 'sync') }; return r; } });
  await t('require', () => JSON.stringify(require('./loader-hooks/common.cjs'))); await t('made', () => require('made')); await t('builtin', () => require('fs') === require('node:fs')); await t('json', () => require('./loader-hooks/j.json').j);
  await t('bad', () => require('bad')); await t('short', () => require('short')); await t('import', async () => (await import('./loader-hooks/real.mjs?1')).at);
  console.log(log.join('\n')); h.deregister(); await t('gone', () => require('made2'));
  const { port1, port2 } = new MessageChannel(); port1.on('message', (x) => console.log('port', x)); port1.unref();
  register('./loader-hooks/ways.mjs', { parentURL: pathToFileURL(__filename), data: { tag: 'T', port: port2 }, transferList: [port2] });
  await t('virtual', async () => { const n = await import('virtual:a'); return n.default + n.url; }); await t('renamed', async () => { const n = await import(pathToFileURL(dir + 'real.mjs')); return [n.real, n.at, n.found]; });
  await t('changed', async () => (await import('./loader-hooks/changed.mjs')).x); await t('common', async () => (await import('./loader-hooks/other.cjs')).default); await t('thrower', () => import('thrower')); await t('missing', () => import('./loader-hooks/not.mjs'));
  await t('no module', () => register('./nothing.mjs', pathToFileURL(__filename)));
  const l = await import('./loader-hooks/real.mjs?2'); console.log(l.at); setTimeout(() => {}, 50);
})();
