// JSON.stringify's short way for plain values, and everything that has to leave it
const J = JSON.stringify, say = (...a) => console.log(...a);
class K { constructor() { this.a = 1; } } class T extends K { toJSON(k) { return 'T' + k; } }
const o = Object.create(null); o.z = 1; const hid = Object.defineProperty({ a: 1 }, 'h', { value: 2 }), get = { get g() { return [1]; }, b: 2 }, circ = { a: {} }; circ.a.b = circ;
const all = [1, -1, 0, -0, 2147483647, -2147483648, 1.5, 1e21, 1e-7, NaN, Infinity, 'x', '', 'a"b', 'a\\b', 'a\nb', '\u0001', '\u007f', 'é', 'ÿ"', '日本', '\ud800', '😀', true, false, null, undefined, () => 1, Symbol('s'),
  {}, [], [[]], [{}], [undefined], [, 1], [() => 1], { a: undefined }, { a: undefined, b: 1, c: undefined }, { a() {} , b: 1 }, { 2: 'two', 1: 'one', x: 0 }, { 'k"ey': 1, 'ké': 'é' }, { a: { b: { c: [1, 'two', { d: null }] } } },
  new K(), new T(), { t: new T(), k: [new T()] }, new Date(0), { d: new Date(5) }, new Map([[1, 2]]), new Uint8Array(3), Object('box'), Object(1), [Object(false)], o, hid, get, { [Symbol('q')]: 1, r: 2 }, /x/g, new Error('e')];
for (const v of all) say(J(v), J([v, v]), J({ k: v, l: 1 }));
for (const v of [{ a: [1, { b: 2 }] }]) say(J(v, null, 2), J(v, ['a']), J(v, (k, x) => typeof x === 'number' ? x + 1 : x), J(v, null, '--'), J(v, undefined), J(v, null), J(v, undefined, undefined));
say(J(), J(undefined)); for (const f of [() => J(circ), () => J(1n), () => J({ a: 1n })]) try { say(f()); } catch (e) { say(e.name, e.message.split('\n')[0]); }
(function () { say(J(arguments), J({ a: arguments })); })(1, 'b');
// joined text, and text that is used again afterwards
let out = 0, keep = []; for (let i = 0; i < 4000; i++) { const s = 'item number ' + i + ' of the long list', q = s + (i % 7 ? ' fine' : ' "odd"') + (i % 11 ? '' : ' é'), r = J({ s, n: i, q: [q, s], ok: !(i & 1), f: i / 4 }); out += r.length; if (i % 500 === 0) keep.push(r, s, q); const b = JSON.parse(r); if (b.s !== s || b.q[0] !== q || b.f !== i / 4) say('WRONG', i); }
say(out, keep.join('|'));
let deep = []; for (let i = 0; i < 300; i++) deep = i & 1 ? [deep] : { d: deep }; say(J(deep).length); say(J(Array.from({ length: 30000 }, (_, i) => 'a longer piece of text ' + i)).length, J('x'.repeat(2e6)).length);
Object.prototype.toJSON = function () { return 'mine'; }; say(J({ a: 1 }), J([1])); delete Object.prototype.toJSON; say(J({ a: 1 }), J([1]));
// typeof, in a loop that becomes machine code; new Array
const kinds = [1, 1.5, NaN, 's', undefined, null, true, false, {}, [], () => 1, class {}, Math.max, Symbol(), 1n, new Proxy({}, {}), new Proxy(() => 1, {}), /x/, (() => 1).bind(), new Date(), new Map()];
const ty = (x) => typeof x, is = (x) => typeof x === 'function' ? 1 : typeof x === 'object' ? 2 : typeof x === 'number' ? 3 : 4; let last; for (let i = 0; i < 500; i++) last = kinds.map((k) => ty(k) + is(k)); say(last.join());
const num = (n) => { let t = ''; for (let i = 0; i < n; i++) t = typeof i + typeof (i * 0.5) + typeof (i > 3) + typeof nothing; return t; }; say(num(5000));
for (const n of [0, 1, 3, 1000, 1001, 5000]) { const a = new Array(n); say(a.length, 0 in a, a.indexOf(undefined), Object.keys(a).length); } for (const f of [() => new Array(-1), () => new Array(1.5)]) try { f(); } catch (e) { say(e.message); }
say(new Array('3'), new Array(1, 2), Array(3).fill(0), new (class extends Array {})(4).length);
