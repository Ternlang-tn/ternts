// f.call from inside the loop, spread and JSON on objects of every kind
function deep(n) { return deep.call(this, n + 1); }
try { deep(0); } catch (e) { console.log(e instanceof RangeError, e.message); }
console.log([3, 1, 2].filter((x) => x > 1), [1, , 3].map((x) => x * 2), [1, 2].filter(Boolean));
function me() { 'use strict'; return [this, ...arguments]; } console.log(me.call(), me.call(1), me.call(1, 2, 3), me.call.call(me, 7, 8));
class K { constructor() {} } try { K.call({}); } catch (e) { console.log(e.name); }
function* g(a) { yield a; } console.log([...g.call(null, 5)]); (async function (a) { return a; }).call(null, 6).then(console.log);
try { [1].map((x) => { throw new Error('in ' + x); }); } catch (e) { console.log(e.message); }
try { ({}).toString.call.call(1); } catch (e) { console.log(e.name); }
const o = { b: 1, 2: 'two', a: 2, 1: 'one', get g() { return this.b + 10; } };
console.log({ ...o }, { z: 1, ...o, b: 5 }, Object.keys({ ...o }), JSON.stringify(o));
const { b, ...rest } = { b: 1, c: 2, d: 3 }; console.log(rest); const p = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7 }, q = { ...p }; q.a = 9; q.h = 8; delete q.b; console.log(p, q);
const hid = { a: 1 }; Object.defineProperty(hid, 'x', { value: 2, enumerable: false }); console.log(JSON.stringify(hid), { ...hid });
const fz = Object.freeze({ a: 1, b: 2 }), uf = { ...fz }; uf.a = 3; console.log(uf, Object.isFrozen(uf)); class C { #p = 1; a = 2; has() { return this.#p; } } console.log({ ...new C() }, JSON.stringify(new C()));
console.log(JSON.stringify({ ...Object.create({ inherited: 1 }), own: 1 }), JSON.stringify(Object.create({ toJSON() { return 'up'; } })));
const w = { a: { toJSON() { delete w.b; w.c = 4; return 1; } }, b: 2, c: 3 }; console.log(JSON.stringify(w));
console.log(JSON.stringify([1, 'a"\\\n\u0001é\ud800😀', null, undefined, () => 1, NaN, -0, 1.5, -2.25, 1e21, 1e-7, 0.001, 123456.789, new Date(0), [], {}, { u: undefined }]), JSON.stringify('long plain text without escapes "then one" and more plain text after it é'));
Object.prototype.toJSON = function () { return 'proto'; }; console.log(JSON.stringify({ a: 1 }), JSON.stringify([1])); delete Object.prototype.toJSON; console.log(JSON.stringify({ a: 1 }));
Array.prototype.toJSON = function () { return 'arr'; }; console.log(JSON.stringify([1])); delete Array.prototype.toJSON; console.log(JSON.stringify([1]), JSON.stringify({ a: 1, b: { c: 2 } }, ['a', 'c']), JSON.stringify({ a: [1, { b: 2 }] }, (k, v) => typeof v === 'number' ? v + 1 : v, 2));
for (const x of [0.1 + 0.2, 0.001, 0.0011, 0.00099, 1e15 + 0.5, 999999999999999.9, 123456789012345.6, -0.5, 1 / 3, 100, 1e300, 5e-324]) console.log(x, String(-x), JSON.stringify(x));
console.log(0 in [1], 1 in [1, , 2], 'length' in [], -1 in [1]);
