const http = require('http');
const s = http.createServer((q, r) => {
  const t = (n, f) => { try { const x = f(); console.log(n, x === r ? 'self' : x); } catch (e) { console.log(n, e.name, e.code, e.message); } };
  t(1, () => r.setHeader('X-A', 'b')); t(2, () => r.setHeader('a b', 'c')); t(3, () => r.setHeader('ab', 'c\n')); t(4, () => r.setHeader('ab', undefined)); t(5, () => r.setHeader(5, 'x')); t(6, () => r.setHeader('N', 5));
  t(7, () => r.setHeader('Set-Cookie', ['a=1', 'b=2'])); t(8, () => r.setHeader('Cookie', ['a=1', 'b=2'])); t(9, () => r.setHeader('b\u0100', 'c')); t(10, () => r.setHeader('uni', '\u0100')); t(11, () => r.setHeader('lat', '\u00e9')); t(12, () => r.setHeader('123', 'num')); t(13, () => r.setHeader('OBJ', { toString() { return 'o'; } })); t(14, () => r.setHeader('', 'x')); t(15, () => r.setHeader('null', null)); t(16, () => r.setHeader('x-a', 'c'));
  if (q.url === '/a') { r.setHeader('Connection', 'close'); r.setHeader('Date', 'now'); r.setHeader('Content-Length', '2'); }
  if (q.url === '/b') { r.setHeader('Transfer-Encoding', 'chunked'); r.setHeader('Trailer', 'x-t'); r.addTrailers({ 'x-t': 'v' }); r.setHeader('Keep-Alive', 'timeout=9'); }
  console.log(r.getHeaders(), r.getHeaderNames(), r.getRawHeaderNames()); r.end('ok');
}).listen(0, () => {
  const c = require('net').connect(s.address().port); let o = ''; const urls = ['/', '/b', '/a'];
  const go = () => c.write(`GET ${urls.shift()} HTTP/1.1\r\nHost: x\r\n\r\n`); go();
  c.on('data', (d) => { o += d.toString('latin1'); if (urls.length) go(); }); c.on('close', () => { console.log(o.replace(/Date: \w+, .*/g, 'Date: D')); s.close(); });
});
const r = /a(b)?/g; console.log(r.test('xab'), r.lastIndex, r.test('xab'), r.lastIndex, RegExp.prototype.test.name, RegExp.prototype[Symbol.replace].name, RegExp.prototype[Symbol.replace].length, String.prototype.replace.length);
class R extends RegExp { exec(s) { console.log('mine'); return super.exec(s); } } console.log(new R('a').test('a')); console.log('a$b'.replace('$', '$$x'), 'abc'.replace('b', (m, i, s) => m + i + s), 'abc'.replace('b', "[$`$'$&]"), 'xyz'.replace('q', 1), 'a1'.replace(1, 2), 'aaa'.replace(/a/g, () => 'b'), 'abab'.replace({ [Symbol.replace]: (s, w) => s + w }, 'Z'), String.prototype.replace.call(12, 1, 3));
process.nextTick((...a) => console.log('tick', a), 1, 2, 3); try { process.nextTick(5); } catch (e) { console.log(e.message); } Promise.resolve().then(() => console.log('micro')); process.nextTick(() => { process.nextTick(() => console.log('t3')); Promise.resolve().then(() => console.log('m2')); });
process.once('uncaughtException', (e) => console.log('caught', e.message)); process.nextTick(() => { throw new Error('boom'); }); process.nextTick(() => console.log('after boom'));
