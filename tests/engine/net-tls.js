// Encrypted connections, to ourselves.
const tls = require('tls'), net = require('net'), fs = require('fs'), path = require('path'), { once } = require('events');
const log = (...a) => console.log(...a), key = fs.readFileSync(path.join(__dirname, 'data/key.pem')), cert = fs.readFileSync(path.join(__dirname, 'data/cert.pem'));
const later = [];
(async () => {
  const s = tls.createServer({ key, cert }, (c) => { later.push(['server', c.encrypted, c instanceof tls.TLSSocket, c instanceof net.Socket]); c.on('error', () => {}); c.on('data', (x) => c.write(x)); c.on('end', () => later.push(['server end'])); });
  s.on('tlsClientError', (e) => later.push(['client error', e instanceof Error])); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const port = s.address().port;
  { const c = tls.connect({ port, host: '127.0.0.1', ca: cert, servername: 'localhost' }, () => log('secure', c.authorized, c.encrypted, c.getProtocol())); c.setEncoding('utf8'); c.write('early '); const l = []; c.on('data', (x) => { l.push(x); if (l.join('') === 'early late') c.end(); }); await once(c, 'secureConnect'); c.write('late'); await once(c, 'close'); log(l.join('')); }
  { const c = tls.connect({ port, host: '127.0.0.1', rejectUnauthorized: false }); await once(c, 'secureConnect'); const big = Buffer.alloc(1_000_000, 'abc'); let n = 0; const l = []; c.on('data', (x) => { l.push(x); n += x.length; if (n === big.length) c.destroy(); }); c.write(big); await once(c, 'close'); log(Buffer.concat(l).equals(big)); }
  // over a connection that has already said something, as databases do it
  const plain = net.createServer((c) => c.once('data', (x) => { c.write('S'); const t = new tls.TLSSocket(c, { isServer: true, secureContext: tls.createSecureContext({ key, cert }) }); t.on('error', () => {}); t.on('data', (x) => t.end('got ' + x)); }));
  plain.listen(0, '127.0.0.1'); await once(plain, 'listening');
  { const raw = net.connect(plain.address().port, '127.0.0.1'); raw.write('tls?'); const [x] = await once(raw, 'data'); log(String(x)); raw.removeAllListeners('data'); const c = tls.connect({ socket: raw, rejectUnauthorized: false }); c.write('hello'); let s = ''; for await (const x of c) s += x; log(s); }
  plain.close(); s.close(); await once(s, 'close'); for (const x of later) log(...x);
})();
