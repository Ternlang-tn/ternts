// ports, transfer, shared memory
const { Worker, MessageChannel, MessagePort, BroadcastChannel, receiveMessageOnPort, isMainThread, parentPort, workerData, setEnvironmentData, getEnvironmentData, markAsUntransferable, SHARE_ENV, threadId } = require('worker_threads');
const ends = (w) => new Promise((y) => w.on('exit', y));
if (isMainThread) (async () => {
  { const { port1, port2 } = new MessageChannel(); port1.postMessage({ a: 1 }); port1.postMessage(2); console.log(receiveMessageOnPort(port2), receiveMessageOnPort(port2), receiveMessageOnPort(port2));
    port2.on('message', (m) => { console.log('p2', m); if (m === 'end') port2.close(); }); port1.on('close', () => console.log('port1 closed')); port2.on('close', () => console.log('port2 closed')); port1.postMessage('x'); port1.postMessage('end'); console.log('sync'); await new Promise((y) => setTimeout(y, 20)); }
  { const { port1, port2 } = new MessageChannel(); port2.onmessage = (e) => { console.log(e.constructor.name, e.type, e.data, e.target === port2, e.ports.length); port2.close(); }; port1.postMessage([1n, new Date(0), /a/g]); const t = setTimeout(() => {}, 5000); await new Promise((y) => port1.on('close', y)); clearTimeout(t); }
  setEnvironmentData('k', { v: 1 }); process.env.WT = 'main';
  const { port1, port2 } = new MessageChannel(), sab = new SharedArrayBuffer(16), i32 = new Int32Array(sab), ab = new ArrayBuffer(8);
  const w = new Worker(__filename, { workerData: { port: port2, sab, how: 1, ab }, transferList: [port2, ab] }); console.log('ab', ab.byteLength, port2 instanceof MessagePort);
  const via = [], direct = []; port1.on('message', (m) => { via.push(m); });
  w.on('message', (m) => { direct.push(m, Atomics.load(i32, 1)); });
  w.on('error', (e) => console.log(e));
  try { w.postMessage(1, [port2]); } catch (e) { console.log(e.name, e.message); }
  try { port1.postMessage(1, [port1]); } catch (e) { console.log(e.name, e.message); }
  { const u = new ArrayBuffer(4); markAsUntransferable(u); try { port1.postMessage(u, [u]); } catch (e) { console.log(e.name, e.message, u.byteLength); } }
  Atomics.wait(i32, 0, 0); console.log('woken', i32[0]);
  const code = await ends(w); while (via.length < 5) await new Promise((r) => setTimeout(r, 2));      // (a port's messages may come after the exit)
  console.log('exit', code, via, direct); port1.close(); console.log(process.env.WT);
  const w2 = new Worker(__filename, { workerData: { how: 2 }, env: SHARE_ENV }); console.log('exit', await ends(w2), process.env.WT, process.env.NEW, 'NEW' in process.env, Object.keys(process.env).includes('NEW'));
  const w3 = new Worker(__filename, { workerData: { how: 3 }, env: { ONLY: 1 }, stdout: true, stderr: true, stdin: true, name: 'named' });
  let o = ''; w3.stdout.on('data', (x) => o += x); w3.stderr.on('data', (x) => o += 'E' + x); w3.stdin.write('hello '); w3.stdin.end('there'); console.log('exit', await ends(w3), o);
  const bc = new BroadcastChannel('b'), got = []; const ws = [1, 2, 3].map(() => new Worker(__filename, { workerData: { how: 4 } }));
  bc.onmessage = (e) => { got.push(e.data); if (got.length === 3) bc.postMessage('go'); }; const l = []; for (const x of ws) x.on('message', (m) => l.push(m)); await Promise.all(ws.map(ends)); bc.close(); console.log(got, l);
})(); else {
  const d = workerData;
  if (d.how === 1) {
    d.port.postMessage(['data', d.ab.byteLength, d.sab.byteLength, getEnvironmentData('k'), process.env.WT]); process.env.WT = 'worker';
    const i = new Int32Array(d.sab); Atomics.store(i, 1, 42); d.port.postMessage('from port'); parentPort.postMessage('m1');
    const b = new Uint8Array([1, 2, 3]); parentPort.postMessage(b, [b.buffer]); d.port.postMessage(b.length); d.port.postMessage({ err: String(new RangeError('r')) });
    setTimeout(() => { Atomics.store(i, 0, 7); d.port.postMessage(Atomics.notify(i, 0)); }, 30);
  }
  if (d.how === 2) { process.env.NEW = 'n'; process.env.WT = 'w2'; }
  if (d.how === 3) { console.log(Object.keys(process.env), require('worker_threads').threadName); console.error('err'); let s = ''; process.stdin.on('data', (x) => s += x).on('end', () => console.log('in', s)); }
  if (d.how === 4) { const b = new BroadcastChannel('b'); b.onmessage = (e) => { if (e.data === 'go') { parentPort.postMessage('went'); b.close(); } }; b.postMessage('hi'); }
}
