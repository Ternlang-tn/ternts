// Modules sent to other threads and cloned, what can't be, and threads that run WebAssembly.
const v8 = require('v8');
const { Worker, isMainThread, parentPort, workerData, MessageChannel, receiveMessageOnPort } = require('worker_threads');
const t = (n, f) => { try { console.log(n, f()); } catch (e) { console.log(n, e.constructor.name, e.name, e.message, e.code); } };
if (!isMainThread) {
  const { m, again } = workerData; const i = new WebAssembly.Instance(m, { h: { say: (x) => x + 100 } });
  const out = [m instanceof WebAssembly.Module, m === again, i.exports.say(5), i.exports.own(), i.exports.mem.buffer.byteLength, WebAssembly.Module.exports(m).length];
  parentPort.on('message', (x) => { if (x.loop) { parentPort.postMessage('loops'); new WebAssembly.Instance(x.loop).exports.go(); } else parentPort.postMessage([out, x.b instanceof WebAssembly.Module, new WebAssembly.Instance(x.b, { h: { say: (x) => x } }).exports.two(), x.b]); });
} else {
  const b = Buffer.from('AGFzbQEAAAABGgZgAAF/YAF/AX9gAAF+YAAAYAABcGACf38AAgkBAWgDc2F5AAEDDg0AAAIDBAMDAwEBAQUBBAgCcAEEZG8AAwUFAQEC0A8GGgV/AUEFC34BQgcLbwHQbwtwAdBwC3AB0HALB3YTA21lbQIAAXQBAAF4AQEBZwMAAmdyAwICZ2YDAwNvbmUAAQN0d28AAgNvd24AAwRzZXRmAAQEZ2V0ZgAFBGluaXQABgRkcm9wAAcFdGluaXQACARjYWxsAAkDc2F5AAoEZ3JvdwALBXN0b3JlAAwEbG9hZAANCQwCAQACAQIAQQALAQEMAQIKbg0EAEEBCwQAQQILCwAjAUIBfCQBIwELBgDSAiQECwQAIwQLDABBAEEAQQX8CAAACwgA/AkA/A0ACwwAQQFBAEEC/AwAAAsHACAAEQAACwYAIAAQAAsGACAAQAALCQAgACABNgIACwcAIAAoAgALCxQCAQVoZWxsbwBB5AALBmxvYWRlZAA0BG5hbWUBEAMAA3NheQEDb25lAgN0d28EBAEAAXIHCQIBA293bgQBZggEAQABZQkEAQABZA==', 'base64'), m = new WebAssembly.Module(b), im = { h: { say: (x) => x } };
  t('clone', () => { const c = structuredClone(m); return [c instanceof WebAssembly.Module, c === m, new WebAssembly.Instance(c, im).exports.one(), Object.prototype.toString.call(c)]; });
  t('twice', () => { const c = structuredClone({ a: m, b: [m] }); return c.a === c.b[0]; });
  t('extra', () => { m.x = 1; const c = structuredClone(m); return c.x; });
  const i = new WebAssembly.Instance(m, im);
  t('instance', () => structuredClone(i)); t('memory', () => structuredClone(i.exports.mem)); t('table', () => structuredClone(i.exports.t)); t('global', () => structuredClone(i.exports.g)); t('fn', () => structuredClone(i.exports.one)); t('exports', () => structuredClone(i.exports));
  t('global value', () => structuredClone(new WebAssembly.Global({ value: 'i32' }, 3)));
  t('transfer module', () => structuredClone(m, { transfer: [m] }));
  t('transfer memory', () => structuredClone(i.exports.mem.buffer, { transfer: [i.exports.mem.buffer] }));
  t('after', () => i.exports.mem.buffer.byteLength);
  t('copy memory', () => structuredClone(i.exports.mem.buffer).byteLength);
  t('transfer()', () => i.exports.mem.buffer.transfer());
  t('v8 memory', () => v8.serialize(i.exports.mem));
  t('error', () => { const e = structuredClone(new WebAssembly.RuntimeError('x')); return [e.name, e.constructor.name, e.message]; });
  const { port1, port2 } = new MessageChannel(); port1.postMessage({ m }); t('port', () => { const x = receiveMessageOnPort(port2).message.m; return [x instanceof WebAssembly.Module, new WebAssembly.Instance(x, im).exports.two()]; }); port1.close();
  const w = new Worker(__filename, { workerData: { m, again: m } });
  w.on('error', (e) => console.log('error', e.name, e.message));
  w.postMessage({ b: m });
  w.on('message', (x) => {
    if (x === 'loops') { setTimeout(async () => console.log('ended', await w.terminate()), 30); return; }
    console.log(x[0], x[1], x[2], x[3] instanceof WebAssembly.Module, new WebAssembly.Instance(x[3], im).exports.one());
    w.postMessage({ loop: new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 7, 6, 1, 2, 103, 111, 0, 0, 10, 9, 1, 7, 0, 3, 64, 12, 0, 11, 11])) });
  });
  w.on('exit', async (c) => {
    console.log('exit', c);
    // several at once, one after another, each with memories of its own
    const code = `const { workerData: { m, n }, parentPort } = require('worker_threads'); const made = [];
      for (let i = 0; i < 4; i++) { const e = new WebAssembly.Instance(m, { h: { say: (x) => x * n } }).exports; e.store(0, n * 100 + i); e.grow(3 + i); e.store(4, e.say(i)); made.push(e); }
      parentPort.postMessage(made.map((e) => [e.load(0), e.load(4), e.mem.buffer.byteLength]).join());
      if (n % 5 === 1) process.exit(n); if (n % 5 === 2) made[0].load(1 << 30); if (n % 5 === 3) new WebAssembly.Instance(m, {});`;
    for (let round = 0; round < 3; round++) console.log((await Promise.all([1, 2, 3, 4, 5, 6].map((k) => new Promise((yes) => { const n = round * 10 + k, out = [n], w = new Worker(code, { eval: true, workerData: { m, n } }); w.on('message', (x) => out.push(x)); w.on('error', (e) => out.push(e.name, e.message, e instanceof Error)); w.on('exit', (c) => yes([n, ...out.slice(1).sort(), c].join(' '))); })))).join('\n'));
  });
}
