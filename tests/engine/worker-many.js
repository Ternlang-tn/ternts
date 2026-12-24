// many workers, many messages both ways, counters all of them share
const { Worker, isMainThread, parentPort, workerData, threadId } = require('worker_threads'), W = 24, N = 400;
if (isMainThread) (async () => {
  const sab = new SharedArrayBuffer(8), n = new Int32Array(sab);
  for (let round = 0; round < 3; round++) {
    const l = await Promise.all(Array.from({ length: W }, (_, k) => new Promise((yes, no) => { const w = new Worker(__filename, { workerData: { sab, k } }); let sum = 0, got = 0; w.on('error', no);
      w.on('message', (m) => { sum += m.v + m.text.length + m.list.length; if (++got === N) w.postMessage(null); }); for (let i = 0; i < N; i++) w.postMessage({ i, text: 'x'.repeat(i % 50), list: [1, 2, { i }] }); w.on('exit', (c) => yes([k, c, got, sum])); })));
    console.log(round, l.every(([k, c, g]) => c === 0 && g === N), l.reduce((a, x) => a + x[3], 0), n[0]);
  }
})(); else {
  const n = new Int32Array(workerData.sab);
  parentPort.on('message', (m) => { if (m === null) return parentPort.close(); Atomics.add(n, 0, 1); parentPort.postMessage({ v: m.i * 2 + m.list[2].i, text: m.text + 'é', list: m.list }); });
}
