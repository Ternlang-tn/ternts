// WeakRef and FinalizationRegistry: what nothing else holds goes, and is told; what was just looked at stays for the job
require('v8').setFlagsFromString('--expose-gc'); const gc = require('vm').runInNewContext('gc'), later = () => new Promise((y) => setTimeout(y, 5));
const said = [], reg = new FinalizationRegistry((v) => { said.push(v); }), keep = { kept: true }, token = {};
const make = () => { const refs = []; for (let i = 0; i < 5; i++) { const o = { i, big: new Array(100).fill(i) }; refs.push(new WeakRef(o)); reg.register(o, 'gone ' + i, i === 3 ? token : undefined); } return refs; };
(async () => {
  const refs = make(), k = new WeakRef(keep); reg.register(keep, 'never');
  console.log(refs.every((r) => r.deref() !== undefined), k.deref() === keep, String(k), Object.prototype.toString.call(reg), k instanceof WeakRef);
  console.log(reg.unregister(token), reg.unregister(token), reg.unregister({}));
  gc(); console.log('same job', refs.map((r) => typeof r.deref()).join());
  await later(); gc(); await later(); gc(); await later();
  console.log(refs.map((r) => typeof r.deref()).join(), k.deref() === keep, said.sort());
  for (const f of [() => new WeakRef(1), () => new WeakRef(Symbol.for('a')), () => new WeakRef(), () => new FinalizationRegistry(), () => reg.register(1), () => reg.register(keep, keep), () => reg.register(keep, 1, 1), () => reg.unregister()]) try { f(); console.log('fine'); } catch (e) { console.log(e.name, e.message); }
  const sy = Symbol('s'); console.log(new WeakRef(sy).deref() === sy, FinalizationRegistry.length, WeakRef.length, WeakRef.name, require('util').types.isWeakSet(k));
  class Cache { #m = new Map(); #r = new FinalizationRegistry((k) => this.#m.delete(k)); set(k, v) { this.#m.set(k, new WeakRef(v)); this.#r.register(v, k); } get size() { return this.#m.size; } }
  const c = new Cache(); (() => { for (let i = 0; i < 1000; i++) c.set(i, { i }); })(); c.set('last', keep); const was = c.size; await later(); gc(); await later(); await later(); console.log(was, c.size);
})();
