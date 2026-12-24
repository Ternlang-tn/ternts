// Responses written in pieces: order on the wire, callbacks, drain, and what else is done with the socket meanwhile.
const http = require('http'), net = require('net'); const log = (...a) => console.log(...a), l = [];
const s = http.createServer((q, r) => {
  const say = (x) => l.push(q.url + ' ' + x), p = q.url; r.on('drain', () => say('drain')); r.on('finish', () => say('finish')); r.on('close', () => say('close'));
  const w = (x, e) => { const v = r.write(x, e, (e) => say('cb ' + (e ? e.code : ''))); say(v + ' ' + (r.writableLength > 0)); };
  if (p === '/text') { w('a'); w('é\u4e2d'); w(''); w(Buffer.from([0, 200, 255])); r.end('z'); }
  else if (p === '/late') { w('a'); setImmediate(() => { w('b'); process.nextTick(() => { w('c'); r.end(); }); }); }
  else if (p === '/length') { r.setHeader('Content-Length', 4); w('ab'); w('cd'); r.end(); }
  else if (p === '/latin') { r.setHeader('X-Y', 'caf\u00e9'); w(Buffer.from('x')); r.end(); }
  else if (p === '/latin2') { r.setHeader('X-Y', 'caf\u00e9'); w('x'); w('hex', 'latin1'); w('6869', 'hex'); r.end('6869', 'hex'); }
  else if (p === '/cork') { w('a'); r.cork(); w('b'); w('c'); r.uncork(); w('d'); r.end(); }
  else if (p === '/trail') { r.writeHead(200, { Trailer: 'X-T' }); w('a'); r.addTrailers({ 'X-T': 1 }); r.end(); }
  else if (p === '/raw') { w('a'); q.socket.write('4\r\nfour\r\n'); r.end('b'); }
  else if (p === '/head') { w('a'); r.end('b'); }
  else if (p === '/big') { let i = 0; const go = () => { while (i++ < 60) if (!r.write(Buffer.alloc(50000, 65 + i % 26))) return r.once('drain', go); r.end('end'); }; go(); }
  else if (p === '/mib') { r.write('x'.repeat(3000000), () => say('big cb')); r.end(Buffer.alloc(3000000, 'y'), () => say('ended')); }
  else if (p === '/strict') { w('q'); r.end(() => say('end cb')); say(r.writableFinished + ' ' + r.writableEnded); }
  else if (p === '/destroy') { w('a'); r.destroy(); }
  else if (p === '/socket-end') { w('a'); q.socket.end(); }
});
const tidy = (x) => x.length > 2000 ? x.length + ' ' + require('crypto').createHash('md5').update(x, 'latin1').digest('hex') : JSON.stringify(x);
const ask = (text, slow) => new Promise((y) => { const c = net.connect(s.address().port, '127.0.0.1', () => c.write(text)); let b = ''; c.setEncoding('latin1'); if (slow) { c.pause(); setTimeout(() => c.resume(), 60); } c.on('data', (d) => { b += d; }); c.on('error', () => {}); c.on('close', () => y(b.replace(/Date: .*?\r\n/g, ''))); });
s.listen(0, '127.0.0.1', async () => {
  const get = (p, m = 'GET', more = '') => `${m} ${p} HTTP/1.1\r\nHost: a\r\n${more}\r\n`, close = 'Connection: close\r\n';
  for (const p of ['/text', '/late', '/length', '/latin', '/latin2', '/cork', '/trail', '/raw', '/strict', '/destroy', '/socket-end', '/big', '/mib']) { l.length = 0; const b = await ask(get(p, 'GET', close), p === '/big' || p === '/mib'); await new Promise((y) => setTimeout(y, 10)); log(p, tidy(b)); if (p !== '/big') log(l.join('|')); }
  l.length = 0; log(tidy(await ask(get('/head', 'HEAD', close)))); log(tidy(await ask(get('/text') + get('/length') + get('/late') + get('/strict', 'GET', close))));
  s.close();
});
