// fetch by a dispatcher: an object of the program's that makes the requests (the package undici has some), given with the call or kept for all.
const http = require('http'), zlib = require('zlib'), seen = (e) => `${e.name} ${e.message} ${e.cause && e.cause.message}`, log = (...a) => console.log(...a);
const make = (f) => ({ dispatch(o, h) { const { body, headers, ...rest } = o; log(rest, Object.keys(headers).sort().join()); let stopped = null; h.onConnect((e) => { stopped = e; h.onError(e); }); (async () => { const l = []; if (body) for await (const x of body) l.push(x); if (!stopped) f(h, Buffer.concat(l).toString(), o); })(); return true; } });
const heads = (...l) => l.map((x) => Buffer.from(x));
const all = async (r) => log(r.status, r.statusText, [...r.headers], r.redirected, r.url, await r.text().catch(seen));
(async () => {
  const echo = make((h, b) => { h.onHeaders(100, [], () => {}, 'Continue'); h.onHeaders(200, heads('X-A', '1', 'Set-Cookie', 'a=b'), () => {}, 'Fine'); h.onData(Buffer.from('got ')); h.onData(Buffer.from(b)); h.onComplete([]); });
  await all(await fetch('http://a.test/x?y=1#z', { dispatcher: echo })); await all(await fetch('http://a.test/', { dispatcher: echo, method: 'POST', body: 'text', headers: { 'X-B': '2' } })); await all(await fetch(new Request('http://a.test/', { dispatcher: echo, method: 'PUT', body: new Blob(['a', 'b']).stream(), duplex: 'half' })));
  await all(await fetch('http://a.test/', { dispatcher: make((h, b, o) => { if (o.path === '/') h.onHeaders(302, heads('Location', '/next'), () => {}, 'Found'); else h.onHeaders(200, [], () => {}, 'OK'); h.onData(Buffer.from(o.path)); h.onComplete([]); }) }));
  const packed = (coding, b) => make((h) => { h.onHeaders(200, heads('Content-Encoding', coding), () => {}, 'OK'); h.onData(b); h.onComplete([]); });
  await all(await fetch('http://a.test/', { dispatcher: packed('gzip', zlib.gzipSync('small')) })); await fetch('http://a.test/', { dispatcher: packed('gzip,gzip,gzip,gzip,gzip,gzip', Buffer.alloc(3)) }).then(all, (e) => log(seen(e)));
  await fetch('http://a.test/', { dispatcher: make((h) => h.onError(new Error('no way'))) }).then(all, (e) => log(seen(e))); await fetch('http://a.test/', { dispatcher: make((h) => { h.onHeaders(200, [], () => {}, 'OK'); h.onData(Buffer.from('half')); setTimeout(() => h.onError(new Error('cut')), 5); }) }).then(all, (e) => log(seen(e)));
  { const c = new AbortController(), p = fetch('http://a.test/', { signal: c.signal, dispatcher: make(() => {}) }); setTimeout(() => c.abort(), 5); await p.catch((e) => log(e.name)); }
  globalThis[Symbol.for('undici.globalDispatcher.1')] = echo; await all(await fetch('http://b.test/')); const s = http.createServer((q, r) => r.end('real')); s.listen(0, '127.0.0.1', () => http.get({ port: s.address().port, host: '127.0.0.1' }, (r) => { r.on('data', (d) => log(String(d))); s.close(); }));
})();
