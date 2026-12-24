// Requests by way of a proxy: agents that were given proxyEnv, and programs whose environment asks for it (this file runs itself for those).
const http = require('http'), https = require('https'), net = require('net'), tls = require('tls'), fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process'), log = (...a) => console.log(...a);
const said = (e) => { const c = e.cause || e; return `${e.name} ${c.code} ${c.message}`; };
const get = (u, o = {}) => new Promise((y) => { const q = (u.startsWith('https') ? https : http).request(u, o, (r) => { let b = ''; r.setEncoding('utf8'); r.on('data', (d) => { b += d; }); r.on('end', () => y(`${r.statusCode} ${b}`)); r.on('error', (e) => y(said(e))); }); q.on('error', (e) => y(said(e) + (e.statusCode ? ' status ' + e.statusCode : ''))); q.end(o.body); });
const ask = (u, o) => fetch(u, o).then(async (r) => `${r.status} ${await r.text()}`, said);
if (process.argv[2] === 'kid') { const { S, T } = process.env; (async () => { await eval(`(async () => { ${process.argv[3]} })()`); })(); return; }
const all = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/tls.json'))), cert = all['good.crt'] + all['mid.crt'], key = all['good.key'], names = {};
const plain = (s) => s.replace(/(127\.0\.0\.1|\[::1\]|other\.test):(\d+)/g, (_, h, p) => `${h === '127.0.0.1' ? '' : h + '/'}${names[p] || 'PORT'}`), listen = (s, name, at = '127.0.0.1') => new Promise((y) => s.listen(0, at, () => { names[s.address().port] = name; y(s.address().port); }));
const heard = [], told = () => { for (const x of heard.splice(0)) log('   ', x); }, first = (b) => plain(b.toString('latin1').split('\r\n\r\n')[0]).split('\r\n').filter((l) => l && l !== '0' && !/^(user-agent|sec-websocket-key)/i.test(l)).join(' | ').slice(0, 400);
let how = 'work';
const proxied = (c) => {
  c.on('error', () => {}); let b = ''; const more = (d) => {
    b += d.toString('latin1'); if (!b.includes('\r\n\r\n')) return; c.off('data', more); heard.push((c.encrypted ? 'tls ' : '') + first(b)); const m = /^CONNECT (\S+):(\d+) /.exec(b);
    if (how === 'end') return c.end(); if (how === 'silent') return; if (how === 'no') return c.end('HTTP/1.1 407 Who are you\r\nContent-Length: 0\r\n\r\n'); if (!m) return c.end('HTTP/1.1 200 OK\r\nContent-Length: 7\r\nConnection: close\r\n\r\nproxied');
    const s = net.connect(+m[2], m[1].replace(/[[\]]/g, ''), () => { if (how === 'slow') { c.write('HTTP/1.1 200 '); setTimeout(() => c.write('Fine\r\nX: y\r\n\r\n'), 10); } else c.write('HTTP/1.1 200 OK\r\n\r\n'); c.once('data', (d) => { if (d[0] !== 22) heard.push('inside ' + first(d)); }); s.pipe(c); c.pipe(s); }); s.on('error', () => c.destroy()); c.on('close', () => s.destroy());
  }; c.on('data', more);
};
(async () => {
  const proxy = net.createServer(proxied), secret = tls.createServer({ cert, key }, proxied), answer = (q, r) => { let n = 0; q.on('data', (d) => { n += d.length; }); q.on('end', () => r.end(`${q.method} ${q.url} ${n}`)); }, a = http.createServer(answer), b = https.createServer({ cert, key }, answer);
  const p = await listen(proxy, 'PROXY'), p2 = await listen(secret, 'SECRET'), S = `http://127.0.0.1:${await listen(a, 'S')}`, T = `https://127.0.0.1:${await listen(b, 'T')}`, P = `http://127.0.0.1:${p}`, ca = all['ca.crt'];

  // agents
  const via = async (what, u, env, o = {}, ao = {}) => { const agent = new (u.startsWith('https') ? https : http).Agent({ proxyEnv: env, ca, ...ao }); log(what, '|', plain(await get(u, { agent, ...o }))); told(); agent.destroy(); };
  await via('plain', S + '/a?b=c', { HTTP_PROXY: P }); await via('kept', S + '/', { http_proxy: P, HTTP_PROXY: 'http://127.0.0.1:1' }, {}, { keepAlive: true }); await via('post', S + '/x', { HTTP_PROXY: P }, { method: 'POST', body: 'text', headers: { 'X-A': '1', Host: 'other.test' } });
  await via('user', S + '/', { HTTP_PROXY: P.replace('//', '//us%40er:pa%3Ass@') }); await via('user only', S + '/', { HTTP_PROXY: P.replace('//', '//user@') }); await via('other kind', S + '/direct', { HTTPS_PROXY: P }); await via('socks', S + '/direct', { HTTP_PROXY: 'socks5://127.0.0.1:1' });
  await via('tls', T + '/a', { HTTPS_PROXY: P }); await via('tls, user, kept', T + '/a', { https_proxy: P.replace('//', '//u:p@') }, {}, { keepAlive: true }); await via('not trusted', T + '/a', { HTTPS_PROXY: P }, {}, { ca: all['ca2.crt'] }); await via('wrong name', T + '/a', { HTTPS_PROXY: P }, { servername: 'bad.test' }); await via('trusted by option', T + '/a', { HTTPS_PROXY: P }, {}, { ca: undefined, rejectUnauthorized: false });
  { const agent = new https.Agent({ proxyEnv: { HTTPS_PROXY: P }, ca, keepAlive: true, maxSockets: 1 }); log('three', await Promise.all([1, 2, 3].map((x) => get(T + '/' + x, { agent })))); told(); agent.destroy(); }
  how = 'slow'; await via('in pieces', T + '/a', { HTTPS_PROXY: P }); how = 'no'; await via('refused', T + '/a', { HTTPS_PROXY: P }); await via('refused', S + '/a', { HTTP_PROXY: P }); how = 'end'; await via('ended', T + '/a', { HTTPS_PROXY: P }); await via('ended', S + '/a', { HTTP_PROXY: P });
  how = 'silent'; { const agent = new https.Agent({ proxyEnv: { HTTPS_PROXY: P } }), q = https.get(T, { agent, timeout: 30 }); await new Promise((y) => { q.on('timeout', () => log('timeout')); q.once('error', (e) => log(said(e))); q.on('close', () => { log('close'); y(); }); }); told(); } how = 'work';
  await via('nobody there', T, { HTTPS_PROXY: 'http://127.0.0.1:1' });
  for (const [no, there] of [['127.0.0.1', true], ['*', true], ['', false], ['example.test, 127.0.0.1', true], ['.0.0.1', true], ['*.0.0.1', true], ['.0.1.1', false], ['127.0.0.0-127.0.0.9', true], ['127.0.0.2-127.0.0.9', false], ['126.0.0.0 - 128.0.0.0', true], [new URL(S).host, true], ['127.0.0.1:1', false], ['27.0.0.1', false]])
    log('no proxy for', plain(no), '|', await get(S + '/', { agent: new http.Agent({ proxyEnv: { HTTP_PROXY: P, NO_PROXY: no } }) }), '|', await get(T + '/', { agent: new https.Agent({ ca, proxyEnv: { HTTPS_PROXY: P, no_proxy: no } }) }), heard.splice(0).length);
  for (const x of ['http://', 'http://a b', 'http://x\r\ny', 'nothing', '']) try { log(JSON.stringify(x), new http.Agent({ proxyEnv: { HTTP_PROXY: x } }).protocol); } catch (e) { log(e.name, e.code, JSON.stringify(e.message)); }

  // whole programs
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'proxy-')), 'ca.pem'); fs.writeFileSync(file, ca); const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/proxy$/i.test(k)));
  let node = process.execPath; if (path.basename(node) !== 'node') { node = path.dirname(file) + '/node'; fs.writeFileSync(node, `#!/bin/sh\nexec '${process.execPath}' --node '' "$0" "$@"\n`, { mode: 0o755 }); }
  const kid = async (what, env, code, args = []) => { const c = spawn(node, [...args, __filename, 'kid', code], { env: { ...clean, NODE_EXTRA_CA_CERTS: file, S, T, ...env } }); let o = ''; for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { o += d; }); const x = await new Promise((y) => c.on('close', y)); log(what, x, '|', plain(o).replace(/^\(.*\n/gm, '').trim().split('\n', what === 'no url' ? 0 : 99).join('\n')); if (what === 'dispatcher') heard.length = 0; told(); };
  const on = { NODE_USE_ENV_PROXY: '1' }, both = 'log(await get(S + "/a"), "|", await ask(S + "/b"));', four = both + 'log(await get(T + "/c"), "|", await ask(T + "/d"));';
  await kid('not asked for', { HTTP_PROXY: P, HTTPS_PROXY: P }, four); await kid('both', { ...on, HTTP_PROXY: P, HTTPS_PROXY: P }, four); await kid('http only', { ...on, HTTP_PROXY: P }, four); await kid('https only', { ...on, HTTPS_PROXY: P }, four); await kid('another value', { NODE_USE_ENV_PROXY: 'yes', HTTP_PROXY: P }, both);
  await kid('option', { HTTP_PROXY: P }, both, ['--use-env-proxy']); await kid('option against', { ...on, HTTP_PROXY: P }, both, ['--no-use-env-proxy']); await kid('NODE_OPTIONS', { NODE_OPTIONS: '--use-env-proxy', HTTP_PROXY: P }, both); await kid('skipped', { ...on, HTTP_PROXY: P, HTTPS_PROXY: P, NO_PROXY: '127.0.0.1' }, four);
  await kid('skipped later', { ...on, HTTP_PROXY: P }, 'log(await ask(S + "/1")); process.env.NO_PROXY = "x.test .0.0.1:" + new URL(S).port; log(await ask(S + "/2")); process.env.NO_PROXY = "127.0.0.1:1"; log(await ask(S + "/3"));');
  await kid('fetch', { ...on, HTTP_PROXY: P.replace('//', '//u%40x:p@') }, 'log(await ask(S, { method: "POST", body: "hi", headers: { "X-A": "b" } }));');
  await kid('much', { ...on, HTTP_PROXY: P }, 'log(await ask(S, { method: "PUT", body: "x".repeat(200000) }));');
  await kid('streamed', { ...on, HTTP_PROXY: P }, 'log(await ask(S, { method: "POST", duplex: "half", body: new Blob(["hi"]).stream() }));');
  await kid('dead', { ...on, HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1' }, four); await kid('no url', { ...on, HTTP_PROXY: 'socks5://127.0.0.1:1' }, '').catch(log);
  await kid('worker', { ...on, HTTP_PROXY: P }, 'await new Promise((y) => new (require("worker_threads").Worker)(`const { S } = process.env; require("http").get(S, { headers: { a: 1 } }, (r) => r.on("data", (d) => { console.log(String(d)); fetch(S).then((r) => r.text()).then(console.log); }))`, { eval: true }).on("exit", y));');
  await kid('proxy over tls', { ...on, HTTP_PROXY: `https://127.0.0.1:${p2}`, HTTPS_PROXY: `https://127.0.0.1:${p2}` }, four);
  await kid('websocket', { ...on, HTTP_PROXY: P }, 'await new Promise((y) => { const w = new WebSocket(S.replace("http", "ws")); w.onclose = (e) => { log(e.code); y(); }; });');
  // what the package undici does with the dispatcher it finds, in both styles of handlers
  await kid('dispatcher', { ...on, HTTP_PROXY: P }, `const d = globalThis[Symbol.for('undici.globalDispatcher.1')]; log(d.constructor.name); const o = { origin: S, path: '/d', method: 'POST', body: 'abc', headers: ['a', 'b'] };
    await new Promise((y) => { let b = ''; d.dispatch(o, { onConnect() {}, onHeaders(s, h, f, t) { log(s, Array.isArray(h), Buffer.isBuffer(h[0]), typeof f, t); return true; }, onData(x) { b += x; return true; }, onComplete(l) { log(b, l); y(); }, onError(e) { log(e); y(); } }); });
    await new Promise((y) => { let b = ''; d.dispatch({ ...o, method: 'GET', body: null, headers: { c: ['d', 'e'] }, query: { q: 1 } }, { onRequestStart(c) { log(typeof c.abort, c.paused); }, onResponseStart(c, s, h, t) { log(s, h['content-length'], t); c.pause(); setTimeout(() => c.resume(), 5); }, onResponseData(c, x) { b += x; }, onResponseEnd(c, t) { log(b, { ...t }); y(); }, onResponseError(c, e) { log(e); y(); } }); });
    await new Promise((y) => d.dispatch(o, { onConnect(stop) { stop(new Error('no')); }, onHeaders() {}, onData() {}, onComplete() {}, onError(e) { log(e.message); y(); } })); await d.close(); d.dispatch(o, { onConnect() {}, onHeaders() {}, onData() {}, onComplete() {}, onError(e) { log(e.code); } }); log(await ask(S));`);
  fs.rmSync(path.dirname(file), { recursive: true }); process.exit();
})();
