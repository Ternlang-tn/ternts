// dgram: datagrams on localhost, connected sockets, options and errors.
const dgram = require('dgram');
const out = (...a) => console.log(...a);
const fails = (f) => { try { f(); out('no error'); } catch (e) { out(e.name, e.code, e.message); } };
const next = (s, ev) => new Promise((y) => s.once(ev, (...a) => y(a)));

async function main() {
  const a = dgram.createSocket('udp4'), b = dgram.createSocket({ type: 'udp4' });
  fails(() => a.address());
  fails(() => a.setBroadcast(true));
  fails(() => dgram.createSocket('udp5'));
  a.bind(0, '127.0.0.1', function () { out('bound', this === a, a.address().address, a.address().family, a.address().port > 0); });
  fails(() => a.bind(0));
  await next(a, 'listening');
  const port = a.address().port;
  b.send('hello', port, '127.0.0.1', (e, n) => out('sent', e, n));
  let [msg, rinfo] = await next(a, 'message');
  out(msg, rinfo.address, rinfo.family, rinfo.size, rinfo.port === b.address().port);
  a.send(Buffer.from('0123456789'), 2, 3, rinfo.port, rinfo.address);
  [msg] = await next(b, 'message'); out(String(msg));
  b.send(['ab', Buffer.from('cd'), new Uint8Array([101])], port, 'localhost');
  [msg] = await next(a, 'message'); out(String(msg));
  fails(() => b.send('x', 0, '127.0.0.1'));
  fails(() => b.send('x', 70000));
  fails(() => b.send(12, port));
  b.send(Buffer.alloc(70000), port, '127.0.0.1', (e) => out(e.code, e.message.startsWith('send EMSGSIZE 127.0.0.1:')));

  // many in a row, in order
  let got = [];
  a.on('message', (m) => { got.push(+m); });
  for (let i = 0; i < 100; i++) b.send(String(i), port);
  for (let i = 0; i < 100 && got.length < 100; i++) await new Promise((y) => setTimeout(y, 50));
  out(got.length, got[0], got[99]);
  a.removeAllListeners('message');

  const c = dgram.createSocket('udp4');
  c.connect(port, '127.0.0.1', () => out('connected', c.remoteAddress().port === port));
  await next(c, 'connect');
  fails(() => c.connect(port));
  fails(() => c.send('x', port, '127.0.0.1'));
  c.send('connected send', (e, n) => out(e, n));
  [msg] = await next(a, 'message'); out(String(msg));
  c.send(Buffer.from('partial'), 0, 4);
  [msg] = await next(a, 'message'); out(String(msg));
  c.disconnect();
  fails(() => c.disconnect());
  fails(() => c.remoteAddress());

  const d = dgram.createSocket('udp4');
  d.bind(port, '127.0.0.1');
  const [err] = await next(d, 'error');
  out(err.code, err.syscall, err.message === `bind EADDRINUSE 127.0.0.1:${port}`, err.address, err.port === port);
  d.close();

  // options and multicast
  const m = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  await new Promise((y) => m.bind(0, y));
  m.setBroadcast(true); m.setTTL(10); m.setMulticastTTL(1); m.setMulticastLoopback(true);
  m.setRecvBufferSize(65536); out(m.getRecvBufferSize() >= 65536);
  m.addMembership('224.0.0.114', '127.0.0.1');
  m.setMulticastInterface('127.0.0.1');
  m.send('to the group', m.address().port, '224.0.0.114');
  [msg] = await next(m, 'message'); out(String(msg));
  m.dropMembership('224.0.0.114', '127.0.0.1');
  fails(() => m.setTTL(0));
  fails(() => m.addMembership('1.2.3.4'));

  const six = dgram.createSocket('udp6');
  six.bind(0, '::1'); await next(six, 'listening');
  six.send('v6', six.address().port);
  [msg, rinfo] = await next(six, 'message'); out(String(msg), rinfo.address, rinfo.family);

  const ac = new AbortController();
  const e = dgram.createSocket({ type: 'udp4', signal: ac.signal });
  e.on('close', () => out('aborted close'));
  ac.abort();
  await new Promise((y) => setTimeout(y, 20));

  for (const s of [a, b, c, m, six]) s.close();
  await next(six, 'close');
  fails(() => a.close());
  fails(() => a.send('x', 1));
  const f = dgram.createSocket('udp4'); f.bind(0); f.unref();
  out('done');
}
main();
