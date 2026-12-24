// a ring buffer in shared memory between two threads: every number arrives once, in order
const { Worker, isMainThread, workerData } = require('worker_threads'), N = 200000, SIZE = 1024;
if (isMainThread) {
  const sab = new SharedArrayBuffer(8 + SIZE * 4), head = new Int32Array(sab, 0, 2), ring = new Int32Array(sab, 8, SIZE);
  const w = new Worker(__filename, { workerData: sab }); w.on('exit', (c) => console.log('exit', c)); let sum = 0, bad = 0, next = 0;
  while (next < N) { const at = Atomics.load(head, 1); if (at === next) { Atomics.wait(head, 1, at, 1000); continue; } for (; next < at; next++) { const v = ring[next % SIZE]; if (v !== next * 7) bad++; sum += v; } Atomics.store(head, 0, next); Atomics.notify(head, 0); }
  console.log(sum, bad);
} else {
  const head = new Int32Array(workerData, 0, 2), ring = new Int32Array(workerData, 8, SIZE);
  for (let i = 0; i < N;) { const at = Atomics.load(head, 0); if (i - at === SIZE) { Atomics.wait(head, 0, at, 1000); continue; } const to = Math.min(N, at + SIZE); for (; i < to; i++) ring[i % SIZE] = i * 7; Atomics.store(head, 1, i); Atomics.notify(head, 1); }
}
