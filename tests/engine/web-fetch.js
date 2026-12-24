// fetch, against servers of our own.
const http = require('http'), net = require('net'), zlib = require('zlib'), log = (...a) => console.log(...a);
const say = (e) => { const c = e.cause; return [e.name, e.message, c && (c.code || c.message || c)].join(' | ').replace(/:\d{4,5}\b/g, ':PORT'); };
let sockets = 0, lines;
const s = http.createServer((q, r) => {
  const p = q.url.split('?')[0]; let b = ''; q.setEncoding('latin1'); q.on('data', (x) => { b += x; }); q.on('error', () => {});
  if (p === '/hang') return; if (p === '/never') { r.write('first'); return; }
  q.on('end', () => {
    if (p === '/echo') { const l = []; for (let i = 0; i < q.rawHeaders.length; i += 2) l.push(`${q.rawHeaders[i]}: ${q.rawHeaders[i + 1].replace(/(127.0.0.1|localhost):\d+/, "$1 HOST").replace(/undici-0\d+/, 'undici-N')}`); return r.end(JSON.stringify([q.method, q.url, l, b.replace(/undici-0\d+/g, 'undici-N')])); }
    if (p.startsWith('/to/')) { r.writeHead(+p.slice(4), { Location: '/echo?x' }); return r.end('moved'); }
    if (p === '/loop') { r.writeHead(302, { Location: '/loop' }); return r.end(); } if (p === '/other') { r.writeHead(302, { Location: `http://localhost:${s.address().port}/echo` }); return r.end(); }
    if (p === '/badto') { r.writeHead(302, { Location: 'ftp://x/' }); return r.end(); }
    if (p === '/gzip') { r.writeHead(200, { 'Content-Encoding': 'gzip' }); return r.end(zlib.gzipSync('packed '.repeat(1000))); } if (p === '/deflate') { r.setHeader('Content-Encoding', 'deflate'); return r.end(zlib.deflateSync('flat')); }
    if (p.startsWith('/lines/')) { const br = p === '/lines/br', l = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'lines.json'), 'utf8'))[br ? 'br' : 'gzip'].map((x) => Buffer.from(x, 'base64')); r.writeHead(200, { 'Content-Encoding': br ? 'br' : 'gzip', 'Content-Type': 'text/event-stream' }); r.write(l[0]); lines = () => { l.shift(); if (l.length > 1) r.write(l[0]); else r.end(l[0]); }; return; }
    if (p === '/broken') { r.setHeader('Content-Encoding', 'gzip'); return r.end('no gzip'); }
    if (p === '/cut') { r.setHeader('Content-Length', 100); r.write('some'); return setTimeout(() => q.socket.destroy(), 20); } if (p === '/drop') return q.socket.destroy();
    if (p === '/big') return r.end(Buffer.alloc(3_000_000, 'abc')); if (p === '/none') { r.writeHead(204); return r.end(); } if (p === '/404') { r.writeHead(404, 'Gone Fishing', { 'X-A': ['1', '2'], 'Set-Cookie': ['a=1', 'b=2'] }); return r.end('no'); }
    if (p === '/slow') { let i = 0; const t = setInterval(() => { r.write(`part ${i}`); if (++i === 3) { clearInterval(t); r.end(); } }, 15); return; }
    r.end('ok');
  });
}).on('connection', () => { sockets++; });
s.listen(0, '127.0.0.1', async () => {
  const u = `http://127.0.0.1:${s.address().port}`;
  const go = async (p, o) => { try { const r = await fetch(u + p, o); log(p, r.status, r.redirected, r.url.slice(u.length), JSON.parse(await r.text())); } catch (e) { log(p, say(e)); } };
  await go('/echo'); await go('/echo?a b=é#h', { headers: { 'X-A': '1', 'user-agent': 'me', Accept: 'x', 'accept-language': 'de', 'accept-encoding': 'br' } }); await go('/echo', { method: 'post', body: 'héllo' }); await go('/echo', { method: 'POST' }); await go('/echo', { method: 'put', body: new Uint8Array([65, 66]) });
  await go('/echo', { method: 'PATCH', body: new URLSearchParams({ a: 'b c' }) }); await go('/echo', { method: 'POST', body: new Blob(['x'], { type: 'a/b' }) }); const f = new FormData(); f.append('a', '1\n2'); f.append('f"', new File(['zz'], 'n"m.txt', { type: 'text/plain' })); await go('/echo', { method: 'POST', body: f });
  await go('/echo', { method: 'POST', duplex: 'half', body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array([65])); c.enqueue(new Uint8Array([66, 67])); c.close(); } }) }); await go('/echo', { method: 'DELETE', body: 'x', headers: { 'content-type': 'q' } }); await go('/echo', { cache: 'no-store', headers: [['A', '1'], ['a', '2']], referrer: 'http://q/' }); await go('/echo', new Request(u, { method: 'OPTIONS' }));
  await go('/echo', { method: 'POST', duplex: 'half', body: (async function* () { yield 'gen'; yield Buffer.from('erated'); })() });
  for (const n of [301, 302, 303, 307, 308]) await go('/to/' + n, { method: 'POST', body: 'b', headers: { authorization: 'z' } }); await go('/other', { headers: { authorization: 'z', cookie: 'c', x: 'y' } }); await go('/loop'); await go('/badto'); await go('/to/302', { redirect: 'error' }); { const r = await fetch(u + '/to/302', { redirect: 'manual' }); log(r.status, r.type, r.headers.get('location'), await r.text()); }
  await go('/to/307', { method: 'POST', duplex: 'half', body: new ReadableStream({ start(c) { c.close(); } }) });
  { const r = await fetch(u + '/404'); log(r.status, r.statusText, r.ok, r.type, [...r.headers].filter(([k]) => k !== 'date'), r.headers.getSetCookie()); try { r.headers.set('a', 'b'); } catch (e) { log(e.message); } log(await r.text()); try { await r.text(); } catch (e) { log(e.message); } }
  { const r = await fetch(u + '/gzip'); log((await r.text()).length, r.headers.get('content-encoding')); } log(await (await fetch(u + '/deflate')).text()); await fetch(u + '/broken').then((r) => r.text()).catch((e) => log(e.name, e.message));
  for (const p of ['/lines/gzip', '/lines/br']) { const r = await fetch(u + p), d = new TextDecoder(); for await (const x of r.body) { log(d.decode(x)); lines(); } }        // (each is sent when the one before has been read)
  { const r = await fetch(u + '/none'); log(r.status, r.body, await r.text()); } { const r = await fetch(u + '/x', { method: 'HEAD' }); log(r.status, r.body, r.headers.get('content-length')); }
  { const r = await fetch(u + '/big'); let n = 0; for await (const x of r.body) { n += x.length; if (!(x instanceof Uint8Array) || x instanceof Buffer) log('wrong'); } log(n, r.bodyUsed); log((await (await fetch(u + '/big')).arrayBuffer()).byteLength); }
  { const r = await fetch(u + '/slow'), l = [], d = new TextDecoder(), c = r.clone(); for await (const x of r.body) l.push(d.decode(x)); log(l, await c.text()); }
  await fetch(u + '/cut').then((r) => r.text()).catch((e) => log(say(e))); await go('/drop'); await go('/x', { method: 'POST', body: 'x', headers: { 'a b': 'c' } });
  { const c = new AbortController(); setTimeout(() => c.abort(), 20); await go('/hang', { signal: c.signal }); await go('/x', { signal: c.signal }); } await go('/hang', { signal: AbortSignal.timeout(20) }); { const c = new AbortController(), r = await fetch(u + '/never', { signal: c.signal }); setTimeout(() => c.abort(new Error('mine')), 20); await r.text().catch((e) => log(e.message)); }
  { const c = new AbortController(), r = await fetch(u + '/never', { signal: c.signal }), g = r.body.getReader(); log(new TextDecoder().decode((await g.read()).value)); setTimeout(() => c.abort(), 20); await g.read().catch((e) => log(e.name)); } { const r = await fetch(u + '/never'); await r.body.cancel(); log(r.bodyUsed); }
  const p = net.createServer(() => {}).listen(0, '127.0.0.1'); await new Promise((y) => p.on('listening', y)); const dead = p.address().port; await new Promise((y) => p.close(y)); await fetch(`http://127.0.0.1:${dead}/`).catch((e) => log(say(e))); for (const x of ['ftp://x/', 'nope', 'file:///x', 'about:blank']) await fetch(x).catch((e) => log(say(e)));
  await fetch(`http://127.0.0.1:${s.address().port}/x`).then((r) => r.text()); const before = sockets; for (let i = 0; i < 5; i++) await (await fetch(u + '/x')).text(); log('kept', sockets - before <= 5); log((await Promise.all(Array.from({ length: 20 }, () => fetch(u + '/x').then((r) => r.text())))).join('').length);
  fetch(u + '/x').then((r) => { log('unread', r.status); s.close(() => log('closed')); s.closeAllConnections(); });
});
