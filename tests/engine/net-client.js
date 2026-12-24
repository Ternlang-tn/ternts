// HTTP clients: requests, agents, and all that can go wrong.
const http = require('http'), https = require('https'), net = require('net'), fs = require('fs'), path = require('path'), os = require('os'), { AsyncLocalStorage } = require('async_hooks'), { Readable, pipeline, finished } = require('stream');
let port = 0; const log = (...a) => console.log(...a.map((x) => typeof x === 'string' ? x.replaceAll(':' + port, ':PORT').replace(/date:.*?GMT/gi, 'date: D') : x)), later = (ms) => new Promise((y) => setTimeout(y, ms));
const listen = (s, ...a) => new Promise((y) => s.listen(...(a.length ? a : [0, '127.0.0.1']), () => y(s.address().port)));
const why = (e) => e && [e.name, e.code, e.message.replaceAll(':' + port, ':PORT')].join(' ');
// A request and all that happens to it, in order.
const ask = (o, body, { quiet } = {}) => new Promise((y) => {
  const l = []; let m; try { m = http.request({ port, host: '127.0.0.1', agent: false, ...o }); } catch (e) { return y('threw ' + why(e)); }
  for (const k of ['finish', 'abort', 'timeout', 'continue']) m.on(k, () => { l.push(k); if (k === 'timeout') m.destroy(); }); m.on('error', (e) => { l.push('error ' + why(e)); setTimeout(over, 60); }); m.on('information', (x) => l.push(`information ${x.statusCode} ${x.statusMessage} ${JSON.stringify(x.headers)}`));
  m.on('response', (r) => { const h = { ...r.headers }; delete h.date; l.push(`${r.statusCode} ${r.statusMessage} ${r.httpVersion} ${JSON.stringify(h)}`); let b = ''; r.setEncoding('latin1'); r.on('data', (d) => { b += d; }); r.on('error', (e) => l.push('res error ' + why(e))); r.on('aborted', () => l.push('aborted')); r.on('end', () => l.push(`end ${b.length > 300 ? b.length : b} ${r.complete} ${JSON.stringify(r.trailers)}`)); r.on('close', () => l.push('res close')); });
  const over = () => y((quiet ? '' : `${m.method} ${m.path} `) + l.join(' | ')); m.on('close', () => setTimeout(over, 5)); if (body !== undefined) m.end(body); else m.end();
});

(async () => {
  const s = http.createServer((q, r) => {
    let b = ''; q.setEncoding('latin1'); q.on('data', (d) => { b += d; }); q.on('error', () => {}); const p = q.url.split('?')[0];
    if (p === '/hang') return; if (p === '/cut') { r.setHeader('Content-Length', 10); r.write('abc'); return setTimeout(() => q.socket.destroy(), 10); } if (p === '/drop') return q.socket.destroy(); if (p === '/slow') { r.write('a'); return setTimeout(() => r.end('b'), 60); }
    q.on('end', () => {
      if (p === '/304') { r.writeHead(304); return r.end(); } if (p === '/204') { r.writeHead(204); return r.end(); } if (p === '/to') { r.writeHead(302, { Location: '/x' }); return r.end('moved'); }
      if (p === '/cookies') { r.setHeader('Set-Cookie', ['a=1', 'b=2']); r.setHeader('X-D', ['1', '2']); return r.end(); } if (p === '/trail') { r.writeHead(200, { Trailer: 'X-T' }); r.write('x'); r.addTrailers({ 'X-T': 'y' }); return r.end(); }
      if (p === '/big') return r.end(Buffer.alloc(3000000, 'z')); if (p === '/hints') { r.writeEarlyHints({ link: '</a>' }); return r.end('h'); } if (p === '/close') { r.setHeader('Connection', 'close'); return r.end('c'); }
      if (p === '/size') return r.end(String(b.length)); r.end(`${q.method} ${q.url} ${b} ${JSON.stringify(q.rawHeaders)}`);
    });
  });
  port = await listen(s);
  for (const p of ['/a?b=c', '/304', '/204', '/to', '/cookies', '/trail', '/big', '/hints', '/close', '/cut', '/drop']) log(await ask({ path: p }));
  log(await ask({ path: '/big', method: 'HEAD' })); log(await ask({ path: '/p', method: 'post', headers: { 'Content-Type': 'text/plain' } }, 'body')); log(await ask({ method: 'PUT', headers: { 'Content-Length': 3 } }, 'abc')); log(await ask({ method: 'DELETE' }, 'x')); log(await ask({ method: 'POST' }));
  log(await ask({ auth: 'user:pass', headers: { 'x-a': ['1', '2'], Cookie: ['a=1', 'b=2'] } })); log(await ask({ headers: ['X-One', '1', 'X-One', '2', 'Host', 'me'] })); log(await ask({ setHost: false })); log(await ask({ setDefaultHeaders: false, headers: { Host: 'x' } })); log(await ask({ method: 'POST', headers: { Expect: '100-continue' } }, 'yes'));
  log(await ask({ path: '/hang', timeout: 30 })); log(await ask({ path: '/slow', timeout: 20 }));
  // what isn't allowed
  for (const o of [{ path: '/a b' }, { path: '/\n' }, { protocol: 'https:' }, { method: 'A B' }, { method: 5 }, { host: 5 }, { agent: {} }, { timeout: 'x' }, { headers: { 'a b': 1 } }, { headers: { a: undefined } }, { headers: { a: 'x\r\ny' } }]) log(JSON.stringify(o), await ask(o));
  try { http.request('nonsense'); } catch (e) { log(e.code, e.message); }
  // nobody there, no HTTP there
  const free = await new Promise((y) => { const n = net.createServer().listen(0, '127.0.0.1', () => { const p = n.address().port; n.close(() => y(p)); }); }); { const was = port; port = free; log(await ask({ port: free })); port = was; }
  const speak = async (text, o, end = true) => { const n = net.createServer((c) => { c.on('error', () => {}); c.once('data', () => { c.write(text); if (end) c.end(); }); }), p = await listen(n), r = await ask({ port: p, ...o }, undefined, { quiet: true }); n.close(); return r.replaceAll(':' + p, ':P'); };
  for (const t of ['garbage\r\n\r\n', 'HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nabc', 'HTTP/1.1 200 OK\r\n\r\nuntil the end', 'HTTP/1.0 200 OK\r\n\r\nold', 'HTTP/1.1 200\r\nContent-Length: 0\r\n\r\n', 'HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n5\r\nhel', 'HTTP/1.1 200 OK\r\nContent-Length: 1\r\nContent-Length: 2\r\n\r\nab', 'HTTP/1.1 100 Continue\r\n\r\nHTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok', 'HTTP/1.1 200 OK\r\nX: ' + 'a'.repeat(20000) + '\r\n\r\n', '', 'HTTP/1.1 101 Switching\r\n\r\nraw']) log(JSON.stringify(t.slice(0, 60)), await speak(t));

  // kept connections
  const agent = new http.Agent({ keepAlive: true, maxSockets: 2 }), used = [], count = () => ['sockets', 'freeSockets', 'requests'].map((k) => Object.values(agent[k]).reduce((n, l) => n + l.length, 0)).join('/');
  const one = (p, o) => new Promise((y, n) => { const m = http.get({ port, host: '127.0.0.1', path: p, agent, ...o }, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => { used.push(m.reusedSocket); y(b); }); }); m.on('error', n); });
  log(await one('/size')); await later(5); log(count()); log(await one('/size')); await later(5); log(used.join(), count(), Object.keys(agent.freeSockets)[0]); const names = []; const all = Promise.all([1, 2, 3, 4, 5].map((i) => one('/size?' + i).then(() => names.push(i)))); log(count()); await all; await later(5); log(names.sort().join(), used.sort().join(), count(), agent.totalSocketCount);
  await one('/close'); await later(5); log(count(), agent.totalSocketCount); s.closeIdleConnections(); await later(20); log(count(), agent.totalSocketCount); log((await one('/size')).length, used.at(-1)); await later(5); agent.destroy(); await later(5); log(count(), agent.totalSocketCount, agent.maxSockets, agent.maxFreeSockets, agent.scheduling, agent.getName({ host: 'a', port: 1, family: 4, socketPath: 'p' }), new https.Agent().getName({ host: 'a', port: 2, servername: 'b', rejectUnauthorized: false }));
  { const m = http.get({ port, host: '127.0.0.1', path: '/size', agent: new http.Agent() }); const r = await new Promise((y) => m.on('response', y)); r.resume(); await new Promise((y) => m.on('close', y)); log('not kept', m.shouldKeepAlive, m.destroyed, m.writableFinished, r.complete); }
  // bytes nobody asked for, on a kept connection
  { let sent; const evil = new Promise((y) => { sent = y; }); const n = net.createServer((c) => { c.on('error', () => {}); c.on('data', () => { c.write('HTTP/1.1 200 OK\r\nContent-Length: 1\r\n\r\na'); setTimeout(() => c.write('HTTP/1.1 200 OK\r\nContent-Length: 4\r\n\r\nevil', sent), 10); }); }), p = await listen(n), a = new http.Agent({ keepAlive: true }); const get = () => new Promise((y) => http.get({ port: p, host: '127.0.0.1', agent: a }, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => y(b)); })); log(await get()); await evil; await later(30); log(await get()); await later(5); a.destroy(); n.close(); }

  // aborting
  for (const how of ['destroy', 'destroy with error', 'abort', 'signal']) for (const when of ['before', 'waiting', 'answered']) {
    const c = new AbortController(), l = []; const m = http.get({ port, host: '127.0.0.1', path: when === 'answered' ? '/slow' : '/hang', agent: false, ...(how === 'signal' && { signal: c.signal }) }); const stop = () => how === 'destroy' ? m.destroy() : how === 'abort' ? m.abort() : how === 'signal' ? c.abort() : m.destroy(new Error('mine'));
    for (const k of ['abort', 'close']) m.on(k, () => l.push(k)); m.on('error', (e) => l.push(why(e))); m.on('response', (r) => { r.on('error', (e) => l.push('res ' + why(e))); r.on('aborted', () => l.push('aborted')); r.on('close', () => l.push('res close')); r.once('data', stop); }); if (when === 'before') stop(); else if (when === 'waiting') m.on('socket', (x) => x.once('connect', () => setTimeout(stop, 5)));
    await new Promise((y) => m.on('close', () => setTimeout(y, 5))); log(how, when, l.join(' | '), m.destroyed, m.aborted);
  }
  // upgrades and tunnels
  s.on('upgrade', (q, c, head) => { c.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\nhi '); c.on('data', (d) => c.end('got ' + d)); }); s.on('connect', (q, c) => { c.write(q.url === 'no:1' ? 'HTTP/1.1 403 No\r\nContent-Length: 0\r\n\r\n' : 'HTTP/1.1 200 OK\r\n\r\n'); c.on('data', (d) => c.end('through ' + d)); c.on('error', () => {}); });
  for (const o of [{ headers: { Connection: 'Upgrade', Upgrade: 'x' } }, { method: 'CONNECT', path: 'a:1' }, { method: 'CONNECT', path: 'no:1' }]) await new Promise((y) => { const m = http.request({ port, host: '127.0.0.1', ...o }); const on = (r, c, head) => { let b = String(head); log(o.method, r.statusCode, r.headers.upgrade, c.listenerCount('data')); c.on('data', (d) => { b += d; }); c.on('close', () => { log(b); y(); }); setTimeout(() => c.write('there'), 5); }; m.on('upgrade', on); m.on('connect', on); m.end(); });

  // much data, a stream as a body, the callback's own context
  await new Promise((y) => { let i = 0; const m = http.request({ port, host: '127.0.0.1', path: '/size', method: 'POST' }, (r) => r.on('data', (d) => log('size', String(d))).on('end', y)); pipeline(Readable.from((function* () { while (i++ < 40) yield Buffer.alloc(100000); })()), m, (e) => log('piped', e === undefined)); });
  const als = new AsyncLocalStorage(), few = new http.Agent({ keepAlive: true, maxSockets: 1 }); await Promise.all(['x', 'y', 'z'].map((v) => als.run(v, () => new Promise((y) => http.get({ port, host: '127.0.0.1', path: '/size', agent: few }, (r) => { const a = als.getStore(); r.on('end', () => { log('context', v, a, als.getStore()); y(); }); r.resume(); }))))); few.destroy();
  await new Promise((y) => { const m = http.get({ port, host: '127.0.0.1', path: '/slow' }); finished(m, (e) => { log('request finished', e); }); m.on('response', (r) => finished(r.resume(), (e) => { log('response finished', e); y(); })); });
  { const m = http.request({ port, host: '127.0.0.1', path: '/x', method: 'POST' }); log(JSON.stringify(m.getHeaders()), m.path, m.method, m.host, m.protocol, m.finished, m.headersSent, m.writableEnded, m.shouldKeepAlive, m.agent === http.globalAgent, http.globalAgent.keepAlive, http.globalAgent.options.timeout, https.globalAgent.defaultPort); m.setHeader('x-late', 1); m.flushHeaders(); log(m.headersSent); m.end(); await new Promise((y) => m.on('response', (r) => { r.resume(); r.on('end', y); })); }

  // other ways to connect
  const file = path.join(os.tmpdir(), `net-client-${process.pid}.sock`), u = http.createServer((q, r) => r.end('unix ' + q.url + q.headers.host)); await listen(u, file); await new Promise((y) => http.get({ socketPath: file, path: '/s' }, (r) => r.on('data', (d) => log(String(d))).on('end', y))); u.close(); u.closeAllConnections();
  log((await ask({ agent: undefined, createConnection: (o) => net.connect(port, '127.0.0.1') })).slice(0, 80)); log((await ask({ agent: undefined, createConnection: (o, f) => { setTimeout(() => f(new Error('no way')), 1); } })));
  const at = (n) => fs.readFileSync(path.join(__dirname, 'data', n)), t = https.createServer({ key: at('key.pem'), cert: at('cert.pem') }, (q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => r.end(q.url + b)); }), sp = await listen(t);
  const safe = (o, body) => new Promise((y) => { const m = https.request({ port: sp, host: '127.0.0.1', servername: 'localhost', ...o }, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => y([r.statusCode, b, m.reusedSocket, r.socket === null || r.socket.encrypted])); }); m.on('error', (e) => y(e.code)); m.end(body); });
  const sa = new https.Agent({ keepAlive: true, ca: at('cert.pem') }); log(await safe({ path: '/1', agent: sa })); await later(5); log(await safe({ path: '/2', method: 'POST', agent: sa }, 'b')); log(await safe({ path: '/3' })); log(await safe({ path: '/4', rejectUnauthorized: false, agent: false })); sa.destroy();
  t.close(); t.closeAllConnections(); s.close(() => log('closed')); s.closeAllConnections(); s.closeIdleConnections(); http.globalAgent.destroy();
})();
