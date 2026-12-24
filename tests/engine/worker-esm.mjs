import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
if (process.env.START) {
  const w = new Worker(new URL(import.meta.url), { workerData: 5, env: {} }); w.on('message', (m) => console.log(m));
  w.on('exit', (c) => { console.log(c); const x = new Worker(new URL('data:text/javascript,import {parentPort} from "worker_threads"; parentPort.postMessage(await Promise.resolve(import.meta.url.slice(0,5)));')); x.on('message', console.log).on('error', console.log).on('exit', (c) => { console.log(c);
    const y = new Worker('import {parentPort} from "worker_threads"; parentPort.postMessage(await 7)', { eval: true, execArgv: ['--input-type=module'] }); y.on('message', console.log).on('error', console.log).on('exit', async (c) => { console.log(c);
      const z = new Worker('const {Worker, parentPort, threadId} = require("worker_threads"); const w = new Worker("console.log(`inner`); setInterval(()=>{},9); require(`worker_threads`).parentPort.postMessage(5)", {eval:true}); w.on("message", m=>{parentPort.postMessage([m, threadId]); process.exit(8)})', { eval: true }); z.on('message', console.log).on('exit', (c) => console.log(c));
    }); }); });
} else { await null; parentPort.postMessage(workerData + 1); }
