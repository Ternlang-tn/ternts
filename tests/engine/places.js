// Where an error says it happened, and what it calls the thing that isn't a function; whose context uncaught errors run in.
const at = (f) => { try { f(); } catch (e) { console.log(e.message, '@', (e.stack.match(/places.js:(\d+:\d+)/) || [])[1]); } };
const a = {}, u = undefined, f = { g: 5, h: {} }, o = { t() { throw new Error('t'); } };
at(() => a.b.c
  ); at(() => a.x()); at(() => f.g(1,
   2)); at(() => f.h.k.l.m); at(() => u()); at(() => new u()); at(() => new f.g(1)); at(() => a.b.c()); at(() => a?.x(3));
at(() => { u.q = {
    a: 1,
  }; });
at(() => { a.b.c = 2; }); at(() => zz); at(() => { throw new Error('thrown'); });
at(() => o.t({
  many: 1,
  lines: 2,
}));
at(() => { const x = a.b.c
  const y = 1; });
const { AsyncLocalStorage } = require('async_hooks'), s = new AsyncLocalStorage(), got = [];
process.on('uncaughtException', (e) => got.push(`${e.message} ${s.getStore()}`)); process.on('unhandledRejection', (e) => got.push(`${e.message} ${s.getStore()} rejected`));
s.run(1, () => setTimeout(() => { throw new Error('timer'); }, 5)); s.run(2, () => { Promise.reject(new Error('promise')); }); s.run(3, async () => { await 1; throw new Error('async'); });
s.run(4, () => process.nextTick(() => { throw new Error('tick'); })); s.run(5, () => setImmediate(() => { throw new Error('immediate'); })); s.run(6, () => queueMicrotask(() => { throw new Error('microtask'); })); s.run(7, () => require('fs').readFile(__filename, () => { throw new Error('file'); }));
setTimeout(() => console.log(got.sort()), 100);
