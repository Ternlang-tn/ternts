// Sockets and servers, talking to themselves.
const net = require('net'), dns = require('dns'), os = require('os'), path = require('path'), fs = require('fs'), { once } = require('events'), { pipeline } = require('stream/promises');
const log = (...a) => console.log(...a);
const open = async (f, o = {}, at = { port: 0, host: '127.0.0.1' }) => { const s = net.createServer(o, f); s.listen(at); await once(s, 'listening'); return s; };
const all = async (s) => { const l = []; for await (const x of s) l.push(x); return Buffer.concat(l); }, gather = async (s) => { const l = []; s.on('data', (x) => l.push(x)); s.resume(); await once(s, 'end'); return Buffer.concat(l); };
const later = [];                                    // (what the server says is told at the end: which side comes first is chance)
(async () => {
  // echo, half-closed
  let s = await open((c) => { const log = (...a) => later.push(a); log('server got', c.remoteAddress, c.remoteFamily, typeof c.remotePort, c.localPort === s.address().port, c.readyState); c.pipe(c); c.on('end', () => log('server end')); c.on('close', (e) => log('server close', e)); });
  log(Object.keys(s.address()), s.address().family, s.address().address, s.listening);
  const c = net.connect(s.address().port, '127.0.0.1', () => log('callback', c.connecting, c.readyState, c.remotePort === s.address().port)); log(c.connecting, c.readyState, c.pending);
  c.setEncoding('utf8'); c.on('connect', () => log('connect')); c.on('ready', () => log('ready')); c.on('data', (x) => log('data', x)); c.on('end', () => log('end')); c.on('close', (e) => log('close', e, c.destroyed, c.readyState));
  c.write('hé'); c.write('llo', () => log('written')); c.end(' done');
  await once(c, 'close'); log(c.bytesRead, c.bytesWritten); s.close(() => log('closed')); await once(s, 'close'); log(s.listening, s.address()); for (const a of later) log(...a);

  // much data both ways, a slow reader: what was not read waits
  const same = (got) => got.equals(big) || `${got.length} bytes, the first wrong one at ${got.findIndex((x, i) => x !== big[i])}`; let heardAll; const served = new Promise((y) => { heardAll = y; }), read = { client: false, server: false, full: false }, big = Buffer.alloc(5_000_000); for (let i = 0; i < big.length; i += 997) big[i] = i & 255;
  s = await open(async (c) => { c.pause(); c.end(big); await new Promise((y) => setTimeout(y, 20)); const got = await gather(c); read.server = same(got); heardAll(); }, { allowHalfOpen: true });
  { const c = net.connect({ port: s.address().port, host: '127.0.0.1', allowHalfOpen: true }); let full = 0; const got = gather(c); for (let i = 0; i < big.length; i += 100000) if (!c.write(big.subarray(i, i + 100000))) { full++; await once(c, 'drain'); } c.end(); read.client = same(await got); read.full = full > 0; }
  s.close(); await once(s, 'close'); await served; log(read);

  // errors
  const free = await open(() => {}), port = free.address().port;
  const taken = net.createServer(); taken.listen(port, '127.0.0.1'); let [e] = await once(taken, 'error'); log(e.code, e.syscall, e.errno, e.message === `listen EADDRINUSE: address already in use 127.0.0.1:${port}`, e.port === port);
  free.close(); await once(free, 'close');
  const r = net.connect(port, '127.0.0.1'); r.on('close', (x) => log('refused closes', x)); [e] = await once(r, 'error'); log(e.code, e.syscall, e.errno, e.address, e.message === `connect ECONNREFUSED 127.0.0.1:${port}`); await once(r, 'close');
  const l = net.connect(port, 'localhost'); [e] = await once(l, 'error'); log(e.constructor.name, e.code, e.message, e.errors.map((x) => x.address).sort()); 
  const n = net.connect(80, 'nowhere.invalid'); [e] = await once(n, 'error'); log(e.code, e.syscall, e.hostname, e.message);
  for (const f of [() => net.connect(70000), () => net.connect({ host: 'x' }), () => net.createServer().listen(-1), () => net.createServer().listen({}), () => net.createServer(7)]) try { f(); } catch (e) { log(e.name, e.code, e.message); }
  net.createServer().close((e) => log(e.code, e.message));

  // reset, destroy with an error, timeouts
  s = await open((c) => { c.on('error', (e) => log('server error', e.code, e.syscall, e.message)); c.on('close', (h) => log('had error', h)); c.once('data', () => c.write('x')); });
  { const c = net.connect(s.address().port, '127.0.0.1'); c.write('a'); await once(c, 'data'); c.resetAndDestroy(); await once(c, 'close'); }
  await new Promise((y) => setTimeout(y, 20));
  { const c = net.connect(s.address().port, '127.0.0.1'); await once(c, 'connect'); c.destroy(new Error('mine')); [e] = await once(c, 'error'); log(e.message); }
  { const c = net.connect(s.address().port, '127.0.0.1'); c.setTimeout(20, () => log('quiet')); await once(c, 'timeout'); c.end(); await once(c, 'close'); }
  { const c = net.connect(s.address().port, '127.0.0.1'); const ac = new AbortController(); c.destroy(); c.on('connect', () => log('never')); await once(c, 'close'); log('destroyed at once'); c.write('x', (e) => log(e.code)); }
  s.getConnections((e, n) => log('connections', n)); s.close(); await once(s, 'close');

  // a socket in the file system; the default address; unref
  const at = path.join(os.tmpdir(), 'net-test-' + process.pid + '.sock');
  s = await open((c) => c.end('unix'), {}, { path: at }); log(s.address() === at, fs.existsSync(at));
  log(String(await all(net.connect(at)))); s.close(); await once(s, 'close'); log(fs.existsSync(at));
  { const c = net.connect(at); [e] = await once(c, 'error'); log(e.code, e.message === `connect ENOENT ${at}`); }
  s = net.createServer((c) => c.end(c.remoteAddress)); s.listen(0); await once(s, 'listening'); log(s.address().address, s.address().family);
  log(String(await all(net.connect(s.address().port, '::1'))), String(await all(net.connect(s.address().port, '127.0.0.1')))); s.maxConnections = 0; s.once('drop', (d) => log('drop', d.remoteFamily)); { const c = net.connect(s.address().port, '::1'); await once(c, 'close'); }
  s.close();
  log(net.isIP('1.2.3.4'), net.isIP('::1'), net.isIP('1.2.3'), net.isIP('fe80::1%lo0'), net.isIP('::ffff:1.2.3.4'), net.isIP('1.2.3.04'), net.isIPv4('x'), net.isIPv6('1::2::3'));

  // dns
  log(await dns.promises.lookup('127.0.0.1'), await dns.promises.lookup('localhost', { family: 4 }), (await dns.promises.lookup('localhost', { all: true, order: 'ipv4first' }))[0]);
  await new Promise((y) => dns.lookup('localhost', 4, (e, a, f) => { log(e, a, f); y(); })); dns.lookup('nowhere.invalid', (e) => log(e.code, e.errno, e.message));
  await new Promise((y) => setTimeout(y, 30));
  const quiet = net.createServer().listen(0); await once(quiet, 'listening'); quiet.unref(); log('over');
})();
if (process.argv[2] === 'why') setTimeout(() => console.log(process.getActiveResourcesInfo()), 2000).unref();
