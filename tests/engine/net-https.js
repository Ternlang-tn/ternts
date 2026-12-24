// An HTTPS server, asked over a TLS connection by hand.
const https = require('https'), tls = require('tls'), fs = require('fs'), path = require('path');
const at = (n) => fs.readFileSync(path.join(__dirname, 'data', n)), tidy = (s) => s.replace(/Date: .*?\r\n/g, '').replace(/\r\n/g, '|');
const s = https.createServer({ key: at('key.pem'), cert: at('cert.pem') }, (q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { r.setHeader('X-S', String(q.socket.encrypted)); if (q.url === '/big') return r.end(Buffer.alloc(500000, 'x')); if (q.url === '/parts') { r.write('a'); return r.end('b'); } r.end(q.method + q.url + b + q.headers.host); }); });
s.on('tlsClientError', () => console.log('not TLS'));
const ask = (text) => new Promise((y) => { const c = tls.connect({ port: s.address().port, host: '127.0.0.1', ca: at('cert.pem'), servername: 'localhost' }, () => c.write(text)); let got = ''; c.setEncoding('latin1'); c.on('data', (d) => { got += d; }); c.on('error', (e) => console.log(e.code)); c.on('close', () => y(tidy(got).slice(0, 400) + ' ' + got.length)); });
s.listen(0, '127.0.0.1', async () => {
  console.log(await ask('GET /1 HTTP/1.1\r\nHost: a\r\n\r\nPOST /2 HTTP/1.1\r\nHost: b\r\nContent-Length: 3\r\n\r\nabcGET /parts HTTP/1.1\r\nHost: c\r\nConnection: close\r\n\r\n'));
  console.log((await ask('GET /big HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n')).slice(-7)); console.log(await ask('nonsense\r\n\r\n'));
  console.log(s instanceof tls.Server, s.keepAliveTimeout, https.Server.name, typeof s.closeAllConnections); s.close(() => console.log('closed'));
});
