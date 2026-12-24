// async_hooks: which callbacks run as part of what, told by a hook's four functions.
const ah = require('async_hooks'), { AsyncResource, AsyncLocalStorage, createHook, executionAsyncId, triggerAsyncId } = ah;
const seen = new Map(), log = []; let depth = 0;
const hook = createHook({
  init(id, type, trigger, resource) { if (['Timeout', 'Immediate', 'TickObject', 'MINE', 'PROMISE'].includes(type)) seen.set(id, { type, trigger, at: executionAsyncId(), object: typeof resource }); },
  before(id) { const s = seen.get(id); if (s) { depth++; s.before = (s.before || 0) + 1; } }, after(id) { const s = seen.get(id); if (s) { depth--; s.after = (s.after || 0) + 1; } }, destroy(id) { const s = seen.get(id); if (s) s.destroyed = true; },
}).enable();
const kind = () => { const s = seen.get(executionAsyncId()); return s ? s.type : 'none'; }, main = executionAsyncId(); console.log(main, triggerAsyncId());
const r = new AsyncResource('MINE'); console.log(r.asyncId() > 1, r.triggerAsyncId(), r.runInAsyncScope((a, b) => { console.log(kind(), executionAsyncId() === r.asyncId(), triggerAsyncId()); return a + b; }, null, 1, 2));
const bound = r.bind(function (x, y) { return [kind(), x, y, this === globalThis || this === undefined]; }); console.log(bound(1, 2), bound.length); r.emitDestroy();
setTimeout(() => { const outer = executionAsyncId(); log.push(['timer', kind(), triggerAsyncId() === main]); process.nextTick(() => log.push(['tick in timer', kind(), triggerAsyncId() === outer])); setImmediate(() => { log.push(['immediate', kind(), triggerAsyncId() === outer]); }); }, 2);
Promise.resolve(1).then(() => { log.push(['then', kind()]); }); (async () => { await null; log.push(['await', kind()]); setTimeout(() => log.push(['timer in async', kind()]), 1); })();
let n = 0; const every = setInterval(() => { if (++n === 3) { clearInterval(every); log.push(['interval', kind(), seen.get(executionAsyncId()).before]); } }, 3);
setTimeout(() => { hook.disable(); console.log(log.sort((a, b) => a[0] < b[0] ? -1 : 1)); const all = [...seen.values()]; console.log(all.filter((s) => s.type === 'MINE').map(({ trigger, ...s }) => s), all.filter((s) => s.type === 'Immediate').map(({ trigger, at, ...s }) => s), all.every((s) => (s.before || 0) - (s.after || 0) <= 1)); const m = seen.size; setTimeout(() => {
  console.log(seen.size === m); }, 1); }, 500);
// The way older context libraries (cls-hooked) follow a context through promises and timers.
const contexts = new Map(); let active = null; const cls = createHook({ init(id) { if (active) contexts.set(id, active); }, before(id) { const c = contexts.get(id); if (c) { stack.push(active); active = c; } }, after(id) { if (contexts.has(id)) active = stack.pop(); } }), stack = [];
cls.enable(); const run = (name, f) => { const was = active; active = { name }; try { f(); } finally { active = was; } }, told = [];
const wait = (ms) => new Promise((y) => setTimeout(y, ms));
for (const name of ['a', 'b']) run(name, async () => { await wait(name === 'a' ? 8 : 4); told.push([name, active && active.name]); await null; told.push([name, active && active.name]); Promise.resolve().then(() => 1).then(() => told.push([name, active && active.name])); process.nextTick(() => told.push([name, active && active.name])); });
setTimeout(() => { cls.disable(); console.log(told.every(([a, b]) => a === b), told.length); }, 300);
const als = new AsyncLocalStorage({ defaultValue: 'none', name: 'mine' }); console.log(als.getStore(), als.name); als.run('in', () => { const snap = AsyncLocalStorage.snapshot(), b = AsyncLocalStorage.bind(() => als.getStore()); als.exit(() => console.log(als.getStore(), snap(() => als.getStore()), b())); });
const { EventEmitterAsyncResource, EventEmitter } = require('events'); class Pool extends EventEmitterAsyncResource {} const p = new Pool({ name: 'Pool' }); als.run('emitter', () => { const q = new EventEmitterAsyncResource('Q'); q.on('x', () => console.log(als.getStore(), executionAsyncId() === q.asyncId)); setTimeout(() => als.run('other', () => q.emit("x")), 700); }); console.log(p instanceof EventEmitter, typeof p.asyncId, p.asyncResource instanceof AsyncResource);
for (const f of [() => createHook({ init: 1 }), () => new AsyncResource(), () => new AsyncResource('x', { triggerAsyncId: -5 }), () => new AsyncResource('x').bind(1)]) try { f(); console.log('fine'); } catch (e) { console.log(e.code, e.message); }
