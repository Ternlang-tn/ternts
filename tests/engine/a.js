console.log('hello', 1 + 2, [1, 2, 3].map((x) => x * 2), { a: 1, b: 'x' });
class A { #p = 3; static s = 9; constructor(x) { this.x = x; } get y() { return this.x + this.#p; } m(...r) { return r.length + this.x; } }
class B extends A { z = 5; constructor() { super(10); } m(a) { return super.m(a, a) + this.z; } }
const b = new B(); console.log(b.y, b.m(1), A.s, b instanceof A, b);
const { x, ...rest } = { x: 1, y: 2, z: 3 }; const [p, , q = 7, ...t] = [1, 2, undefined, 4, 5]; console.log(x, rest, p, q, t);
function* g(n) { try { for (let i = 0; i < n; i++) { const r = yield i; if (r) console.log('got', r); } } finally { console.log('done'); } } console.log([...g(3)]); const it = g(5); it.next(); console.log(it.next('hey'));
const f = () => { try { return 'r'; } finally { console.log('fin'); } }; console.log(f());
const fs = []; for (let i = 0; i < 3; i++) fs.push(() => i); console.log(fs.map((f) => f()));
console.log('a-b-c'.replace(/-(\w)/g, (_, c) => c.toUpperCase()), /(?<y>\d{4})-(\d\d)/.exec('on 2026-12-22').groups.y, 'a1b22'.split(/\d+/), 'x'.padStart(3, '-'));
(async () => { await null; console.log('async', await Promise.all([1, Promise.resolve(2)])); try { await Promise.reject(new Error('no')); } catch (e) { console.log(e.message); } })();
let o = { a: { b: null } }; console.log(o?.a?.b?.c, o.q?.(), o.a.b ?? 'dflt'); label: for (const i of [1, 2, 3]) for (const j of [1, 2]) { if (j === 2) continue label; if (i === 3) break label; console.log(i, j); }
console.log(new Map([[1, 'a'], ['k', { z: 1 }]]), new Set([1, 1, 2]), JSON.stringify({ a: [1, { b: 2 }], c: undefined, d: 'q"\n' }), JSON.parse('{"a":[1,2.5,"\\u0041"]}'));
console.log(0.1 + 0.2, 1e21, 5e-7, -0, 1 / 3, 2 ** 40, 7 % 3, -7 >> 1, -7 >>> 28, typeof null, typeof f, `t${1 + 1}u`); switch (3) { case 1: console.log('one'); case 3: console.log('three'); case 4: console.log('four'); break; default: console.log('no'); }
console.log([3, 1, 2].sort(), [5, 25, 100].sort(), [3, 1, 2].sort((a, b) => b - a), Object.entries({ b: 1, 2: 2, 1: 1 }));
