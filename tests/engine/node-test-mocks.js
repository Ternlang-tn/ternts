// node:test's mocks and timers, and what a test's context has.
const { test, mock } = require('node:test'), assert = require('assert'), out = [];
const say = (...a) => out.push(a.map((x) => typeof x === 'string' ? x : require('util').inspect(x, { breakLength: Infinity })).join(' ')), wrong = (f) => { try { f(); say('no error'); } catch (e) { say(e.name, e.code, e.message); } };
test('functions', () => {
  const f = mock.fn((a, b) => a + b); f(1, 2); f.call({ t: 1 }, 3, 4); say(f.mock.callCount(), f.mock.calls.map((c) => [c.arguments, c.result, c.error, c.target, c.this]));
  f.mock.mockImplementation(() => 'other'); say(f()); f.mock.mockImplementationOnce(() => 'once'); say(f(), f()); f.mock.mockImplementationOnce(() => 'fifth', 7); say(f(), f(), f()); f.mock.resetCalls(); say(f.mock.callCount()); f.mock.restore(); say(f(5, 6));
  const g = mock.fn(() => { throw new Error('g'); }); try { g(); } catch {} say(g.mock.calls[0].error.message, g.mock.calls[0].result, typeof g.mock.calls[0].stack);
  const h = mock.fn(() => 1, () => 2, { times: 2 }); say(h(), h(), h()); say(mock.fn().name, mock.fn(function named() {}).name, mock.fn()());
  class A { constructor(x) { this.x = x; } } const N = mock.fn(A); const a = new N(3); say(a.x, a instanceof A, N.mock.calls[0].target === N, N.mock.calls[0].this === a);
  wrong(() => mock.fn(5)); wrong(() => mock.fn(() => {}, 5)); wrong(() => mock.fn(() => {}, () => {}, { times: 0 })); wrong(() => f.mock.mockImplementation(1)); wrong(() => f.mock.mockImplementationOnce(() => {}, -1));
});
test('methods', (t) => {
  const o = { n: 1, add(x) { return this.n + x; }, get v() { return this.n; }, set v(x) { this.n = x; } }, original = o.add;
  const m = t.mock.method(o, 'add'); say(o.add(2), m.mock.calls.length, o.add === m); t.mock.method(o, 'add', () => 'mocked'); say(o.add(1)); m.mock.restore(); t.mock.restoreAll(); say(o.add === original);
  const g = t.mock.getter(o, 'v', () => 42); say(o.v, g.mock.callCount()); const s = t.mock.setter(o, 'v', function (x) { this.n = x * 2; }); o.v = 5; say(o.n, s.mock.calls[0].arguments);
  wrong(() => t.mock.method(o, 'none')); wrong(() => t.mock.method(5, 'x')); wrong(() => t.mock.method(o, 'n')); wrong(() => t.mock.method(o, 'v', () => {}, { getter: true, setter: true })); wrong(() => t.mock.getter(o, 'v', { getter: false }));
  if (t.mock.property) { const p = t.mock.property(o, 'n', 9); say(o.n); o.n = 10; say(o.n, p.mock.accessCount(), p.mock.accesses.map((x) => [x.type, x.value])); p.mock.mockImplementationOnce(1); say(o.n, o.n); p.mock.restore(); say(o.n); }
});
test('timers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'setImmediate', 'Date'], now: 1000 }); let l = [];
  setTimeout((x) => l.push(['timeout', x, Date.now()]), 100, 'arg'); const i = setInterval(() => l.push(['interval', Date.now()]), 40); setImmediate(() => l.push('immediate')); const c = setTimeout(() => l.push('never'), 50); clearTimeout(c);
  t.mock.timers.tick(39); say(l); t.mock.timers.tick(1); t.mock.timers.tick(100); say(l, new Date().getTime()); clearInterval(i); t.mock.timers.setTime(5000); say(Date.now(), new Date(5).getTime(), typeof Date(), Date.isMock); setTimeout(() => l.push('all'), 9999); t.mock.timers.runAll(); say(l.at(-1), Date.now());
  const { setTimeout: wait } = require('timers/promises'); const p = wait(10, 'v'); t.mock.timers.tick(10); say(await p); t.mock.timers.reset(); say(Math.abs(Date.now() - 1e12) > 1e11);
  wrong(() => t.mock.timers.tick(1)); wrong(() => t.mock.timers.enable({ apis: ['nothing'] })); t.mock.timers.enable(); wrong(() => t.mock.timers.enable()); wrong(() => t.mock.timers.tick(-1)); t.mock.timers.reset();
});
test('context', async (t) => {
  say(t.name, t.fullName, t.passed, t.error, t.attempt, t.signal instanceof AbortSignal, require('path').basename(t.filePath));
  await t.test('inner', { tags: 1 }, (u) => { say(u.fullName); u.skip('why'); u.todo(); }); let n = 0; await t.waitFor(() => { if (++n < 3) throw new Error('not yet'); return n; }, { interval: 1 }).then(say);
  await assert.rejects(t.waitFor(() => { throw new Error('never'); }, { interval: 1, timeout: 10 }), (e) => (say(e.message, e.cause?.message), true));
  t.assert.deepEqual({ a: 1 }, { a: 1 }); say(Object.keys(t.assert).sort()); t.after(() => say('after')); wrong(() => t.plan('x')); wrong(() => t.test('x', { timeout: -1 }, () => {})); wrong(() => t.test('x', { concurrency: 'a' }));
});
process.on('exit', () => console.log(out.join('\n')));
// The report has times: it goes nowhere.
process.stdout.write = ((w) => function (x, ...a) { return /^(?:[✔✖ℹ▶﹣ ]|\n|$)/.test(String(x)) ? true : w.call(this, x, ...a); })(process.stdout.write);
