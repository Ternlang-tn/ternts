// fork: messages both ways, disconnect, exit codes, silent output, and errors.
const cp = require('child_process'), fs = require('fs'), path = require('path');
const out = (...a) => console.log(...a);
if (process.argv[2] === 'child') {
  process.send({ ready: true, argv: process.argv.slice(3), env: process.env.WHO, fd: process.env.NODE_CHANNEL_FD === undefined, connected: process.connected });
  process.on('message', (m) => {
    if (m === 'bye') { process.disconnect(); return; }
    if (m.big) return process.send({ length: m.big.length });
    process.send({ echo: m });
  });
  process.on('disconnect', () => { console.log('child disconnected', process.connected); });
} else if (process.argv[2] === 'quiet') {
  // no listener: the channel alone doesn't keep it running
  process.send('gone soon', () => process.exit(7));
} else {
  const next = (c) => new Promise((y) => c.once('message', y));
  (async () => {
    const c = cp.fork(__filename, ['child', 'x'], { env: { ...process.env, WHO: 'me' }, silent: true });
    let said = ''; c.stdout.on('data', (d) => said += d);
    out(await next(c), c.connected);
    out(c.send({ n: 1, s: 'ü\n', a: [null, true] }));
    out(await next(c));
    c.send({ big: 'x'.repeat(1 << 21) });
    out(await next(c));
    for (let i = 0; i < 100; i++) c.send(i);
    let sum = 0, n = 0;
    await new Promise((y) => c.on('message', (m) => { sum += m.echo; if (++n === 100) y(); }));
    out(sum);
    c.removeAllListeners('message');
    const ev = [];
    c.on('disconnect', () => ev.push('disconnect'));
    c.on('exit', (code) => ev.push('exit ' + code));
    c.send('bye');
    await new Promise((y) => c.on('close', y));
    out(ev.sort(), c.connected, said);
    c.on('error', (e) => out('error', e.code, e.message));
    out(c.send('late'));
    await new Promise((y) => setTimeout(y, 20));
    const q = cp.fork(__filename, ['quiet']);
    q.on('message', (m) => out(m));
    q.on('exit', (code) => out('quiet exit', code));
    try { cp.fork(__filename, { stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { out(e.code); }
  })();
}
