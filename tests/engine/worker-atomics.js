const { Worker, isMainThread, workerData, parentPort } = require('worker_threads');
if (isMainThread) (async () => {
  const s = new SharedArrayBuffer(16), i = new Int32Array(s), b = new BigInt64Array(s);
  console.log(Atomics.waitAsync(i, 0, 1), Atomics.waitAsync(i, 0, 0, 0)); const r = Atomics.waitAsync(i, 0, 0, 10); console.log(r.async, r.value instanceof Promise); setTimeout(() => {}, 50); console.log(await r.value);
  const q = Atomics.waitAsync(i, 0, 0), q2 = Atomics.waitAsync(b, 1, 0n); const w = new Worker(__filename, { workerData: s }); console.log(await q.value, await q2.value); w.on('exit', (c) => { console.log('exit', c); const z = Atomics.waitAsync(i, 1, 0); console.log(Atomics.notify(i, 1)); z.value.then(console.log); Atomics.waitAsync(i, 1, 0).value.then(console.log); });
})(); else { const i = new Int32Array(workerData), b = new BigInt64Array(workerData); while (!Atomics.notify(i, 0)); while (!Atomics.notify(b, 1, 5)); }
