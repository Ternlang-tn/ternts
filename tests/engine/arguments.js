// arguments: an object of its own kind, that works wherever a list does
const util = require('util');
function sloppy(a, b) { return arguments; }
function strict(a) { 'use strict'; return arguments; }
function rested(...r) { return [arguments, r]; }
function defaults(a = 1) { return arguments; }
for (const [n, x] of Object.entries({ sloppy: sloppy(1, 'b', 3), strict: strict(1, 2), empty: sloppy(), defaults: defaults(4) })) {
  console.log(n, Array.isArray(x), Object.prototype.toString.call(x), x instanceof Array, x instanceof Object, Object.getPrototypeOf(x) === Object.prototype, x.length, typeof x.map, JSON.stringify(x), JSON.stringify([x, { x }], null, 1));
  console.log(Object.keys(x), 'length' in x, x.hasOwnProperty('length'), x.hasOwnProperty('0'), Object.getOwnPropertySymbols(x), x, util.inspect({ x }), util.types.isArgumentsObject(x), String(x));
  console.log([...x], Array.from(x), Array.prototype.slice.call(x, 1), Array.prototype.map.call(x, (y) => y + '!'), Math.max(...x), [].concat(x).length, [].concat([...x]).length, Object.entries(x));
  for (const y of x) console.log('of', y); for (const k in x) console.log('in', k);
  const [p, q = 'none', ...others] = x; console.log(p, q, others, { ...x });
}
console.log(sloppy(1).callee === sloppy, Object.getOwnPropertyDescriptor(sloppy(1), 'callee').enumerable, sloppy(1)[Symbol.iterator] === Array.prototype.values, Object.getOwnPropertyDescriptor(sloppy(7), '0'));
{ const [a, r] = rested(1, 2); console.log(Array.isArray(a), Array.isArray(r), r); }
function pass() { return Math.min.apply(null, arguments) + sum.apply(this, arguments) + sum(...arguments); } function sum(a, b, c) { return a + b + c; } console.log(pass(1, 2, 3));
function nested() { return (() => arguments[1])(); } console.log(nested(5, 6));
function change() { arguments[0] = 'new'; Array.prototype.shift.call(arguments); return arguments; } console.log(change(1, 2, 3).length, change(1, 2)[0]);
class A { constructor() { this.n = arguments.length; } } class B extends A {} class C extends A { constructor() { super(...arguments); this.m = arguments.length; } } console.log(new B(1, 2).n, new C(1, 2, 3));
require('assert').deepStrictEqual(sloppy(1, 2), sloppy(1, 2)); try { require('assert').deepStrictEqual(sloppy(1), [1]); } catch (e) { console.log(e.code); } try { require('assert').deepEqual(sloppy(1), [1]); console.log('loosely equal'); } catch (e) { console.log(e.code); }
console.log(util.isDeepStrictEqual(sloppy(1), sloppy(2)), Object.isFrozen(Object.freeze(sloppy(1))), typeof sloppy(1), Reflect.ownKeys(sloppy(1, 2)));
console.log(new Set(sloppy(1, 1, 2)), Object.assign([], sloppy(8, 9)), Buffer.from(sloppy(1, 2)), new Uint8Array(sloppy(3, 4)), Promise.all(sloppy(1)) instanceof Promise);
