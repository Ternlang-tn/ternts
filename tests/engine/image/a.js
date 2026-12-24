globalThis.big = [];
for (let i = 0; i < 200000; i++) big.push({ id: i, name: 'n' + i, half: i / 2 });
class P { #x; constructor(x) { this.#x = x; } get twice() { return this.#x * 2; } never() { return 'compiled late ' + [1, 2.5, 'three'].join(); } }
globalThis.P = P; globalThis.old = new P(4);
let n = 0; globalThis.next = () => ++n;
globalThis.sym = Symbol('kept'); globalThis.m = new Map([[sym, 1], ['a', { deep: [1, 2, 3] }]]);
globalThis.weak = new WeakMap([[big, 'by object']]);
globalThis.gen = (function* () { yield 1; yield 2; yield 3; })(); gen.next();
globalThis.re = /(\d+)-(\w+)/g; globalThis.fails = () => { throw new RangeError('from the image'); };
globalThis.bytes = new Uint8Array([1, 2, 250]); globalThis.huge = 12345678901234567890n; next();
