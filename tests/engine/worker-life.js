// a worker's life: how it ends, and what its parent hears
const { Worker } = require('worker_threads');
const run = (code, o, f) => new Promise((yes) => { const w = new Worker(code, { eval: true, ...o }); const l = []; for (const k of ['online', 'message', 'error', 'messageerror', 'exit']) w.on(k, (x) => { l.push(k + ':' + (x instanceof Error ? x.constructor.name + ' ' + x.name + ' ' + x.message + ' ' + x.code + JSON.stringify({ ...x, code: undefined }) : require('util').inspect(x))); if (k === 'exit') yes(l); }); f && f(w); });
(async () => {
  const t = async (n, ...a) => console.log(n, await run(...a));
  await t('empty', '');
  await t('exit3', 'process.exit(3)');
  await t('exitCode', 'process.exitCode = 5');
  await t('throw', 'throw new TypeError("bad")');
  await t('throwprop', 'throw Object.assign(new RangeError("bad"), {code:"X", a:1, f(){}})');
  await t('throwobj', 'throw {a:1}');
  await t('reject', 'Promise.reject(new Error("rej"))');
  await t('myerr', 'class My extends Error{constructor(m){super(m);this.name="My";this.x=2}} throw new My("m")');
  await t('exithandler', 'process.on("exit", c=>console.log("exit handler", c)); process.exit(4)');
  await t('exithandler2', 'process.on("exit", c=>{console.log("exit handler", c); process.exitCode=9})');
  await t('loop', 'while(true);', {}, (w) => w.once('online', () => setTimeout(async () => console.log('t', await w.terminate()), 50)));
  await t('loop2', 'let i=0; try { while(true) i++; } catch { console.log("no") } finally { console.log("no") }', {}, (w) => w.once('online', () => setTimeout(async () => console.log('t', await w.terminate()), 50)));
  await t('loop3', '[1,2].sort(()=>{for(;;);})', {}, (w) => w.once('online', () => setTimeout(async () => console.log('t', await w.terminate()), 50)));
  await t('loop4', 'function f(){ for(;;) g() } function g(){return 1} setTimeout(()=>f(),1)', {}, (w) => w.once('online', () => setTimeout(async () => console.log('t', await w.terminate()), 50)));
  await t('idle', 'setInterval(()=>{}, 1000)', {}, (w) => w.once('online', () => setTimeout(async () => console.log('t', await w.terminate()), 50)));
  await t('wait', 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0)', {}, (w) => w.once('online', () => setTimeout(async () => console.log('t', await w.terminate()), 50)));
  await t('exit in finally', 'try { process.exit(2) } finally { console.log("no") }');
  await t('chdir', 'process.chdir("/")');
  await t('nofile', '/nope/x.js', { eval: false });
  for (const f of ['x.js', 'file:///x.js', 5, new URL('http://a/b')]) try { new Worker(f); } catch (e) { console.log(e.name, e.code, e.message); }
  try { new Worker('', { eval: true, workerData: () => 1 }); } catch (e) { console.log(e.name, e.code, e.message); }
})();
