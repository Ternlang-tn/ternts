// HTTP servers, as seen by a client that writes and reads the bytes itself.
const http = require('http'), net = require('net'), { Readable, pipeline, finished } = require('stream');
const log = (...a) => console.log(...a), later = (ms) => new Promise((y) => setTimeout(y, ms));
const tidy = (s) => s.replace(/Date: .*?(\r\n|$)/g, 'Date: D$1').replace(/\r\n/g, '|');
const serve = (o, f) => new Promise((y) => { const s = http.createServer(o, f); s.listen(0, '127.0.0.1', () => { s.p = s.address().port; y(s); }); });
// What comes back for these pieces, sent one after the other, until the server ends it or has been quiet for a while.
const raw = (s, pieces, { quiet = 60, gap = 0, end } = {}) => new Promise((y) => {
  const c = net.connect({ port: s.p, host: '127.0.0.1', allowHalfOpen: true }); let got = '', t; const over = (how) => { clearTimeout(t); c.destroy(); y(tidy(got) + ' <' + how + '>'); };
  c.setEncoding('latin1'); c.on('data', (d) => { got += d; clearTimeout(t); t = setTimeout(over, quiet, 'open'); }); c.on('end', () => over('ended')); c.on('error', (e) => over(e.code));
  c.on('connect', async () => { for (const p of [].concat(pieces)) { if (c.destroyed || c.writableEnded) break; c.write(p, 'latin1'); if (gap) await later(gap); } if (end) c.end(); t = setTimeout(over, quiet * 5, 'open'); });
});
const R = (line, ...h) => [line + ' HTTP/1.1', 'Host: x', ...h, '', ''].join('\r\n');

(async () => {
  // what a handler sees and sends
  const s = await serve((q, r) => {
    const l = []; q.setEncoding('utf8'); q.on('data', (d) => l.push(d));
    const p = q.url.split('?')[0];
    if (p === '/echo') return q.on('end', () => r.end(JSON.stringify([q.method, q.url, q.httpVersion, q.headers, q.rawHeaders, l.join(''), q.trailers, q.rawTrailers, q.complete])));
    if (p === '/chunks') { r.write('one'); r.write(Buffer.from('two')); r.write(''); r.end('three'); return; }
    if (p === '/length') { r.setHeader('Content-Length', 6); r.write('abc'); r.end('def'); return; }
    if (p === '/none') { r.statusCode = 204; r.end('ignored'); return; }
    if (p === '/same') { r.writeHead(304, { ETag: '"x"' }); r.end(); return; }
    if (p === '/head') { r.writeHead(201, 'Made Here', { 'X-One': 1, 'x-two': ['a', 'b'], 'Set-Cookie': ['c=1', 'd=2'] }); r.end('body'); return; }
    if (p === '/list') { r.setHeader('x-one', 'was'); r.writeHead(200, ['X-One', 'is', 'X-Dup', '1', 'X-Dup', '2']); r.end(); return; }
    if (p === '/latin') { r.setHeader('X-L', 'caf\xe9'); r.end(Buffer.from('b')); return; }
    if (p === '/utf') { r.end('h\u00e9\u4e2d\u{1f600}'); return; }
    if (p === '/enc') { r.end('616263', 'hex'); return; }
    if (p === '/trailer') { r.writeHead(200, { Trailer: 'X-T' }); r.write('a'); r.addTrailers({ 'X-T': 'last' }); r.end(); return; }
    if (p === '/close') { r.setHeader('Connection', 'close'); r.end('bye'); return; }
    if (p === '/early') { r.writeEarlyHints({ link: '</a.css>; rel=preload', 'x-y': 'z' }); r.writeProcessing(); r.end('ok'); return; }
    if (p === '/removed') { r.removeHeader('Date'); r.removeHeader('Connection'); r.removeHeader('Content-Length'); r.removeHeader('Transfer-Encoding'); r.end('all'); return; }
    if (p === '/slow') { r.flushHeaders(); setTimeout(() => r.write('later '), 5); setTimeout(() => r.end('done'), 10); return; }
    r.statusCode = 404; r.end('no ' + q.url);
  });
  for (const x of ['/echo?a=1&b=%20', '/chunks', '/length', '/none', '/same', '/head', '/list', '/latin', '/utf', '/enc', '/trailer', '/close', '/early', '/removed', '/slow', '/x']) log(x, await raw(s, R('GET ' + x), { quiet: x === '/slow' ? 500 : 60 }));
  for (const x of ['/echo', '/chunks', '/length', '/head', '/x']) log('HEAD', x, await raw(s, R('HEAD ' + x)));
  log('body', await raw(s, R('POST /echo', 'Content-Length: 5') + 'hello'));
  log('chunked', await raw(s, R('POST /echo', 'Transfer-Encoding: chunked', 'Trailer: X-Z') + '3\r\nabc\r\nA;ext=1\r\n0123456789\r\n0\r\nX-Z: 9\r\nx-z: 8\r\n\r\n'));
  log('one by one', await raw(s, [...R('PUT /echo', 'Transfer-Encoding: chunked') + '2\r\nab\r\n1\r\nc\r\n0\r\n\r\n'], { quiet: 200 }));
  log('same names', await raw(s, R('GET /echo', 'Accept: a', 'accept: b', 'Cookie: a=1', 'Cookie: b=2', 'Content-Type: x/1', 'Content-Type: x/2', 'Set-Cookie: q', 'Set-Cookie: r', 'X-E:', 'X-S:   spaces  \t', '__proto__: 1')));
  log('1.0', await raw(s, 'GET /chunks HTTP/1.0\r\n\r\n')); log('1.0 keep', await raw(s, 'GET /head HTTP/1.0\r\nConnection: keep-alive\r\n\r\n')); log('1.0 echo', await raw(s, 'GET /echo HTTP/1.0\r\n\r\n'));
  log('close', await raw(s, R('GET /echo', 'Connection: close'))); log('many', await raw(s, R('GET /x') + R('GET /chunks') + R('POST /echo', 'Content-Length: 2') + 'hi' + R('HEAD /x') + R('GET /none') + R('GET /length')));
  log('half closed', await raw(s, R('GET /x'), { end: true })); log('lines before', await raw(s, '\r\n\r\n' + R('GET /x')));
  // what isn't HTTP, or not as it should be
  for (const [n, t] of Object.entries({ 'no host': 'GET / HTTP/1.1\r\n\r\n', nonsense: 'hello\r\n\r\n', 'bad method': 'GETT / HTTP/1.1\r\nHost: x\r\n\r\n', lower: 'get / HTTP/1.1\r\nHost: x\r\n\r\n', version: 'GET / HTTP/1.7\r\nHost: x\r\n\r\n', protocol: 'GET / HTTQ/1.1\r\n\r\n',
    'space in name': R('GET /', 'X Y: 1'), 'space before colon': R('GET /', 'Xy : 1'), 'no colon': R('GET /', 'Xy'), folded: R('GET /', 'X: 1', ' 2'), 'length twice': R('POST /', 'Content-Length: 1', 'Content-Length: 1') + 'a', 'bad length': R('POST /', 'Content-Length: 1x') + 'a', 'negative length': R('POST /', 'Content-Length: -1'), 'length and chunked': R('POST /', 'Content-Length: 1', 'Transfer-Encoding: chunked') + '0\r\n\r\n',
    'not chunked last': R('POST /', 'Transfer-Encoding: chunked, gzip') + '0\r\n\r\n', 'control': R('GET /', 'X: a\x01b'), 'bare LF': 'GET / HTTP/1.1\nHost: x\n\n', 'bad size': R('POST /echo', 'Transfer-Encoding: chunked') + 'zz\r\n', 'big head': R('GET /', 'X: ' + 'a'.repeat(17000)), 'big target': R('GET /' + 'a'.repeat(17000)) }))
    log(n, await raw(s, t));
  log('ended early', await raw(s, R('POST /echo', 'Content-Length: 5') + 'he', { end: true })); log('ended in head', await raw(s, 'GET / HT', { end: true })); log('nothing', await raw(s, '', { end: true }));
  // expectations
  log('expect', await raw(s, [R('POST /echo', 'Expect: 100-continue', 'Content-Length: 2'), 'ok'], { gap: 10, quiet: 500 })); log('expect other', await raw(s, R('POST /echo', 'Expect: tea', 'Content-Length: 0')));
  s.on('checkContinue', (q, r) => { if (q.url === '/no') { r.writeHead(413); r.end(); } else { r.writeContinue(); q.resume(); r.end('checked'); } }); s.on('checkExpectation', (q, r) => { r.writeHead(400); r.end(q.headers.expect); });
  log('check', await raw(s, R('POST /yes', 'Expect: 100-continue', 'Content-Length: 2') + 'ok')); log('refused', await raw(s, R('POST /no', 'Expect: 100-continue', 'Content-Length: 2'))); log('check other', await raw(s, R('GET /', 'Expect: tea')));
  await new Promise((y) => s.close(y)); log('closed', s.listening);

  // answers in the order of the questions, whatever the order they are ready in
  const o = await serve((q, r) => { log('asked', q.url); setTimeout(() => { log('answer', q.url); r.write('<'); r.end(q.url + '>'); }, 40 - 10 * q.url.at(-1)); });
  log(await raw(o, R('GET /1') + R('GET /2') + R('GET /3'))); o.close();

  // upgrades
  const u = await serve((q, r) => r.end('plain ' + q.upgrade));
  log('no listener', await raw(u, R('GET /', 'Connection: Upgrade', 'Upgrade: foo'))); log('connect alone', await raw(u, 'CONNECT a.b:443 HTTP/1.1\r\nHost: a.b\r\n\r\n'));
  u.on('upgrade', (q, c, head) => { log('upgrade', q.url, q.headers.upgrade, q.upgrade, String(head), c.listenerCount('data')); c.write('HTTP/1.1 101 Switching Protocols\r\n\r\n'); c.on('data', (d) => { c.write('[' + d + ']'); if (String(d) === 'end') c.end(); }); });
  u.on('connect', (q, c, head) => { log('connect', q.url, String(head)); c.end('HTTP/1.1 200 OK\r\n\r\nthrough'); });
  log(await raw(u, [R('GET /ws', 'Connection: keep-alive, Upgrade', 'Upgrade: websocket') + 'first', 'second', 'end'], { gap: 10 })); log(await raw(u, 'CONNECT a.b:443 HTTP/1.1\r\nHost: a.b\r\n\r\nabc')); log('not one', await raw(u, R('GET /', 'Upgrade: foo'))); u.close();

  // clientError, timeouts, limits
  const failures = [], e = await serve({ requestTimeout: 60, headersTimeout: 40, connectionsCheckingInterval: 20, keepAliveTimeout: 30, keepAliveTimeoutBuffer: 10, maxHeaderSize: 300 }, (q, r) => { q.on('error', (x) => failures.push(x.code + ' ' + x.message)); q.resume(); q.on('end', () => r.end('ok')); });
  log('slow head', await raw(e, 'GET / HTTP/1.1\r\n', { quiet: 100 })); log('slow body', await raw(e, R('POST /', 'Content-Length: 3') + 'a', { quiet: 100 })); log('kept', await raw(e, R('GET /'), { quiet: 200 })); log('small limit', await raw(e, R('GET /', 'X: ' + 'a'.repeat(400))));
  e.on('clientError', (x, c) => { log('clientError', x.code, x.message, c.writable); c.end('HTTP/1.1 400 Mine\r\n\r\n'); }); log(await raw(e, 'what\r\n\r\n')); log(await raw(e, R('POST /', 'Content-Length: 3') + 'a', { quiet: 100 })); e.close(); await later(20); log(failures);
  const m = await serve((q, r) => r.end(q.url)); m.maxRequestsPerSocket = 2; m.on('dropRequest', (q) => log('dropped', q.url)); log(await raw(m, R('GET /1') + R('GET /2') + R('GET /3'))); m.close();
  const h = await serve({ uniqueHeaders: ['x-u'], joinDuplicateHeaders: true, requireHostHeader: false }, (q, r) => { r.setHeader('X-U', ['a', 'b']); r.end(JSON.stringify(q.headersDistinct) + JSON.stringify(q.headers)); }); log(await raw(h, 'GET / HTTP/1.1\r\nAuthorization: 1\r\nAuthorization: 2\r\nHost: 3\r\n\r\n')); h.setTimeout(30, () => log('timeout')); log(await raw(h, 'GET / HT', { quiet: 40 })); h.closeAllConnections(); h.close();

  // the order of events, and the misuse of a response
  let done; const all = new Promise((y) => { done = y; });
  const v = await serve(async (q, r) => {
    const say = (n) => (...a) => log(n, ...a.filter((x) => x !== undefined).map((x) => x && x.code || typeof x));
    for (const k of ['end', 'close', 'readable']) q.on(k, say('req ' + k)); for (const k of ['finish', 'close', 'prefinish', 'socket', 'error']) r.on(k, say('res ' + k)); finished(r, say('finished')); finished(q, say('finished req'));
    const bad = (f) => { try { log('fine', typeof f()); } catch (x) { log(x.name, x.code, x.message); } };
    bad(() => r.setHeader('a b', 1)); bad(() => r.setHeader('', 1)); bad(() => r.setHeader('a', undefined)); bad(() => r.setHeader('a', 'x\ny')); bad(() => r.setHeader('a', '\u4e2d')); bad(() => r.setHeader(5, 'x')); bad(() => r.writeHead(99)); bad(() => r.writeHead(200, { 'x y': 1 })); bad(() => r.writeHead(200, 'a\nb')); r.statusMessage = undefined; bad(() => r.write(null)); bad(() => r.write(5)); bad(() => r.getHeader());
    r.setHeader('X-Case', 'v'); r.appendHeader('x-case', ['w']); r.setHeaders(new Map([['m', '1']])); log(r.getHeader('X-CASE'), r.hasHeader('x-case'), r.getHeaderNames(), r.getRawHeaderNames(), r.getHeaders(), r.headersSent, r.writableEnded, r.writableFinished, r.statusCode, r.statusMessage); r.removeHeader('m');
    r.write('x', () => log('written')); log(r.headersSent, r.statusMessage, r.chunkedEncoding); bad(() => r.setHeader('a', 'b')); bad(() => r.writeHead(200)); bad(() => r.removeHeader('a'));
    r.end('y', () => log('end called')); log(r.writableEnded, r.writableFinished, r.finished); r.end(); r.end((x) => log('again', x && x.code)); log(r.write('late', (x) => log('late', x.code))); await later(20); log(r.writableFinished, r.destroyed, r.closed, r.socket, q.destroyed, q.complete); done();
  });
  log(await raw(v, R('GET /'))); await all; v.close();

  // a client that leaves
  const a = await serve((q, r) => { q.on('aborted', () => log('aborted')); q.on('error', (x) => log('req error', x.code, x.message)); q.on('close', () => log('req close', q.destroyed, q.aborted)); r.on('close', () => { log('res close', r.writableFinished, r.destroyed); finishedAll(); }); r.on('finish', () => log('never')); q.resume(); r.write('part'); });
  let finishedAll; let gone = new Promise((y) => { finishedAll = y; }); { const c = net.connect(a.p, '127.0.0.1', () => c.write(R('POST /', 'Content-Length: 10') + 'abc')); c.once('data', () => c.destroy()); c.on('error', () => {}); } await gone; await later(10); a.close();

  // much data both ways, with back-pressure
  const big = Buffer.alloc(300000, 'abcdefghij'), b = await serve((q, r) => { let n = 0, i = 0; q.on('data', (d) => { n += d.length; }); q.on('end', () => { r.setHeader('X-Got', n); pipeline(new Readable({ read() { setImmediate(() => this.push(i++ < 20 ? big : null)); } }), r, (x) => log('sent', x === undefined, r.writableFinished)); }); });
  await new Promise((y) => { const c = net.connect(b.p, '127.0.0.1'); let n = 0, first; c.on('data', (d) => { first ??= String(d.subarray(0, 60)); n += d.length; }); c.on('close', () => { log(tidy(first), n > 6000000 && n < 6010000); y(); }); c.write(R('POST /', 'Connection: close', 'Content-Length: 3000000')); for (let i = 0; i < 10; i++) c.write(big); });
  // closing: idle connections go at once, busy ones when they are done
  const answers = []; b.removeAllListeners('request'); b.on('request', (q, r) => { if (q.url === '/idle') r.end('i'); else answers.push(r); });
  const idle = raw(b, R('GET /idle'), { quiet: 500 }), busy = raw(b, R('GET /busy', 'Connection: close'), { quiet: 500 }); await later(40); b.close(() => log('server closed')); await later(20); log(await idle); answers[0].end('b'); log(await busy);
  try { http.createServer({ headersTimeout: 5, requestTimeout: 1 }); } catch (x) { log(x.code, x.message); } try { http.createServer({ keepAliveTimeout: 'x' }); } catch (x) { log(x.code); } try { http.createServer(5); } catch (x) { log(x.code); }
  const w = http.createServer(); log(w.timeout, w.keepAliveTimeout, w.headersTimeout, w.requestTimeout, w.maxHeadersCount, w.maxRequestsPerSocket, w.listening, w instanceof net.Server, http.maxHeaderSize, http.METHODS.length, http.STATUS_CODES[418]);
})();
