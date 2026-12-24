// The order in which Node runs things, and what keeps a program alive.
const { AsyncLocalStorage, AsyncResource } = require('async_hooks'), { promisify } = require('util'), timers = require('timers/promises');
const log = (...a) => console.log(...a);
setTimeout(() => { log('t1'); process.nextTick(() => log('t1 tick')); Promise.resolve().then(() => log('t1 promise')); }, 1);
setTimeout(() => log('t1b'), 1);
setImmediate(() => {
  log('immediate'); setImmediate(() => log('immediate 2')); process.nextTick(() => log('imm tick'));
});
setImmediate(() => log('immediate b'));
process.nextTick(() => { log('tick'); Promise.resolve().then(() => { log('promise in tick'); process.nextTick(() => log('tick in promise')); }); });
process.nextTick(log, 'tick', 2);
Promise.resolve().then(() => log('promise'));
queueMicrotask(() => log('micro'));
for (let t = Date.now(); Date.now() - t < 3;);
log('main');

const later = (ms) => new Promise((y) => setTimeout(y, ms));
const near = (t, ms) => { const d = performance.now() - t; return d >= ms - 1.5 && d < ms + 60; };
(async () => {
  await later(20);
  let t = performance.now(); await later(50); log('50 ms', near(t, 50));
  let n = 0; await new Promise((y) => { const i = setInterval(() => { if (++n === 3) { clearInterval(i); y(); } }, 5); }); log('interval', n);
  const a = setTimeout(() => log('never'), 5); clearTimeout(a); const b = setTimeout(() => log('never'), 5); clearTimeout(+b); clearTimeout(undefined); clearTimeout(12345);
  const u = setTimeout(() => log('never: unref'), 100000); log(u.hasRef(), u.unref().hasRef(), u === u.ref()); u.unref();
  t = performance.now(); let r = 0; const f = setTimeout(() => { r++; log('refreshed', near(t, 40)); }, 25); await later(15); f.refresh(); await later(40); log(r);
  await new Promise((y) => { const order = []; setTimeout(() => order.push(30), 30); setTimeout(() => order.push(10), 10); setTimeout(() => order.push(20), 20); setTimeout(() => { log(order.join()); y(); }, 40); });
  log(await timers.setTimeout(2, 'value'), await timers.setImmediate('now'), await promisify(setTimeout)(1, 'p'));
  const ac = new AbortController(); setTimeout(() => ac.abort(), 3); await timers.setTimeout(10000, 0, { signal: ac.signal }).catch((e) => log(e.name, e.code, e.message));
  let k = 0; for await (const v of timers.setInterval(2, 'v')) { if (++k === 3) break; } log('async interval', k);
  try { setTimeout('x'); } catch (e) { log(e.code, e.message); }

  const s = new AsyncLocalStorage(), s2 = new AsyncLocalStorage();
  await s.run('one', async () => {
    log(s.getStore()); await later(1); log('after await', s.getStore());
    setImmediate(() => { log('immediate', s.getStore()); setTimeout(() => log('timer', s.getStore()), 1); }); process.nextTick(() => log('tick', s.getStore()));
    await Promise.all([s.run('two', async () => { await later(60); log(s.getStore()); }), s2.run('other', async () => { await later(120); log(s.getStore(), s2.getStore()); })]);
    log(s.exit(() => s.getStore()), s.getStore());
  });
  log(s.getStore());
  const bound = s.run('bound', () => AsyncResource.bind(() => s.getStore())), snap = s.run('snap', () => AsyncLocalStorage.snapshot()); log(bound(), snap(() => s.getStore()));
  { const { EventEmitter } = require('events'), e = new EventEmitter(); e.on('x', () => log('event', s.getStore())); s.run('emitter', () => e.emit('x')); }
  s.enterWith('entered'); await null; log(s.getStore()); { const { promise, resolve } = Promise.withResolvers(); setTimeout(() => s.run('resolver', resolve), 1); await promise; log(s.getStore()); }

  process.once('unhandledRejection', (e, p) => { log('unhandled', e.message, p instanceof Promise); });
  Promise.reject(new Error('lost')); await later(2);
  const p = Promise.reject(new Error('caught in time')); process.nextTick(() => p.catch((e) => log(e.message)));
  await later(1);
  process.once('uncaughtException', (e, from) => log('uncaught', e.message, from)); setTimeout(() => { throw new Error('thrown'); }, 1); setTimeout(() => log('goes on'), 1);
  await later(5);
  process.once('SIGUSR2', (...a) => log('signal', ...a)); const alive = setInterval(() => {}, 1000); process.kill(process.pid, 'SIGUSR2'); await later(50); clearInterval(alive);
  let more = 1; process.on('beforeExit', (c) => { log('beforeExit', c); if (more--) setTimeout(() => log('more'), 1); });
  process.on('exit', (c) => { log('exit', c, process.exitCode); setTimeout(() => log('never'), 0); });
  process.exitCode = 3;
})();
