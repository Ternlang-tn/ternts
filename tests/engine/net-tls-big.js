// A lot of data there and back over TLS, again and again: no end of it may be left lying in the socket.
const tls = require('tls'), fs = require('fs'), path = require('path');
const key = fs.readFileSync(path.join(__dirname, 'data/key.pem')), cert = fs.readFileSync(path.join(__dirname, 'data/cert.pem')), N = 1000000;
const s = tls.createServer({ key, cert }, (c) => { c.on('error', () => {}); c.on('data', (x) => c.write(x)); });
const once = (port) => new Promise((y, no) => {
  const c = tls.connect({ port, host: '127.0.0.1', rejectUnauthorized: false }, () => c.write(Buffer.alloc(N, 'abc'))); let n = 0;
  const t = setTimeout(() => no(new Error('stuck after ' + n)), 3000);
  c.on('data', (x) => { n += x.length; if (n === N) { clearTimeout(t); c.destroy(); y(); } });
});
s.listen(0, '127.0.0.1', async () => { let k = 0; try { for (; k < 60; k++) await once(s.address().port); } catch (e) { console.log(e.message); } console.log(k); process.exit(); });
