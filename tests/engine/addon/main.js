// Prints what every function of addon.c gives. The first argument is the directory with the compiled add-ons; with a
// second one the loops are short (for JS_POISON=1, which collects at nearly every call).
const path = require('path'), dir = path.resolve(process.argv[2]), lots = process.argv[3] ? 100 : 1, x = require(dir + '/addon.node');
const show = (v, deep = 0) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'symbol' || typeof v !== 'object' && typeof v !== 'function') return Object.is(v, -0) ? '-0' : typeof v === 'bigint' ? v + 'n' : String(v);
  if (v === null) return 'null';
  if (v === globalThis) return 'globalThis';
  if (typeof v === 'function') return `[function ${v.name} ${v.length}]`;
  if (v instanceof Error) return `[${v.constructor.name} ${v.name}: ${v.message}${v.code !== undefined ? ' ' + show(v.code) : ''}]`;
  if (v instanceof String) return `[String ${show(String(v))}]`;
  if (v instanceof Date) return `[Date ${v.getTime()}]`;
  if (v instanceof Promise) return '[Promise]';
  if (v instanceof ArrayBuffer || typeof SharedArrayBuffer === 'function' && v instanceof SharedArrayBuffer) return `[buffer ${Array.from(new Uint8Array(v))}]`;
  if (v instanceof DataView) return `[view ${v.byteOffset} ${v.byteLength}]`;
  if (Buffer.isBuffer(v)) return `[Buffer ${Array.from(v)}]`;
  if (ArrayBuffer.isView(v)) return `[${v.constructor.name} ${Array.from(v).map(String)}]`;
  if (deep > 4) return '...';
  if (Array.isArray(v)) return `[${Array.from(v, (y, i) => i in v ? show(y, deep + 1) : '-').join(', ')}]`;
  if (Object.prototype.toString.call(v) === '[object Arguments]') return `[arguments ${v.length}]`;
  return `{${Reflect.ownKeys(v).map((k) => { const d = Object.getOwnPropertyDescriptor(v, k); return `${String(k)}${d.enumerable ? '' : '~'}${d.writable || d.set ? '' : '!'}${d.configurable ? '' : '#'}: ${show(d.get ? 'getter' : d.value, deep + 1)}`; }).join(', ')}}`;
};
const say = (name, ...v) => console.log(name, ...v.map((y) => show(y)));
const attempt = (f) => { try { return f(); } catch (e) { return ['threw', e]; } };

say('exports', Object.keys(x).length, x.echo);
say('old', require(dir + '/old.node'));
const m = { exports: {} }; process.dlopen(m, dir + '/old.node'); say('dlopen', m.exports);
say('missing', attempt(() => { try { process.dlopen({ exports: {} }, dir + '/none.node'); } catch (e) { return e.code; } }));
say('cached', require(dir + '/addon.node') === x);

for (const [i, v] of x.make().entries()) say('make ' + i, v);
say('shared symbol', x.make().includes(Symbol.for('shared')));
say('external strings', x.external_strings());

class Shape { constructor(a) { this.a = a; } }
const things = [undefined, null, true, false, 0, -0, 1.5, NaN, Infinity, -Infinity, 2 ** 31, -(2 ** 31) - 1, 2 ** 32 + 5, 2 ** 53, 1e19, -1e19, 1e300, '', 'x', '12', 'é€😀', '\ud800', Symbol('s'), 10n, {}, [], [1, , 3], () => 1, Shape, new Shape(1), new Date(5), /x/, new Map(), Promise.resolve(1), new Error('e'), new TypeError('t'),
  new Uint8Array(3), new Float64Array(2), new Uint8ClampedArray(1), new BigInt64Array(1), new ArrayBuffer(4), new DataView(new ArrayBuffer(4)), Buffer.from('buf'), new Proxy({}, {}), new String('boxed'), Object.create(null)];
things.forEach((v, i) => say('thing ' + i, x.kind(v), x.numbers(v), x.strings(v), x.is(v), x.detached(v), x.date(v)));
for (const v of [undefined, null, 5, '12', 'x', true, '', NaN, [3], {}, 5n]) say('coerce', x.coerce(v));
say('coerce symbol', x.coerce(Symbol('q')));
for (const v of [0n, 1n, -1n, 2n ** 63n, -(2n ** 63n), 2n ** 64n - 1n, 2n ** 64n, -(2n ** 100n) + 3n, 2n ** 200n + 12345678901234567890n, 5]) say('big', x.bigs(v));
for (const s of ['', 'abc', 'abcdefghij', 'éééé', '€€€€', '😀😀😀', 'a\0b', 'ab\ud800c', 'x'.repeat(5) + '€']) say('string', x.strings(s));
say('equals', x.strict_equals(NaN, NaN), x.strict_equals('ab', 'a' + 'b'), x.strict_equals(0, -0), x.strict_equals(1, '1'), x.strict_equals(things[24], things[24]));

// objects
const o = { a: 1, get g() { return this.a + 1; }, 3: 'three', [Symbol.for('k')]: 'sym' }, p = Object.create(o, { own: { value: 1, enumerable: true }, hid: { value: 2 } });
for (const k of ['a', 'g', 3, '3', Symbol.for('k'), 'none', 'toString']) say('get', x.get(o, k), x.get(p, k), x.has(p, k));
say('get odd', x.get('str', 'length'), x.get(5, 'toFixed'), x.get(undefined, 'a'), x.get(null, 'a'), x.get({ get a() { throw new RangeError('getter'); } }, 'a'));
say('set', x.set(o, 'b', 2), x.set(o, 4, 'four'), x.set(o, Symbol.for('z'), 0), x.set(Object.freeze({ a: 1 }), 'a', 2), x.set({ set a(v) { throw new Error('setter ' + v); } }, 'a', 2), x.set(null, 'a', 1), o);
say('delete', x.del(o, 'b'), x.del(o, 'none'), x.del(Object.freeze({ a: 1 }), 'a'), o);
say('named', x.named({}, 5), x.named([], 'v')); const l = [1, 2, 3]; say('element', x.element(l, 'five'), l, x.element({}, 1));
say('proto', x.proto(p)[1] === o, x.proto([])[1] === Array.prototype, x.proto(Object.create(null)), x.proto(5)[1] === Number.prototype);
for (const mode of [0, 1]) for (const filter of [0, 1, 2, 4, 8, 16, 2 | 16]) for (const conv of [0, 1]) if (mode || filter & 2) say(`names ${mode} ${filter} ${conv}`, x.names(p, mode, filter, conv), x.names(o, mode, filter, conv));
say('names array', x.names([7, 8], 1, 0, 0), x.names([7, 8], 1, 2, 1));
say('freeze', Object.isFrozen(x.freeze({ a: 1 })[1]), Object.isSealed(x.seal({ a: 1 })[1]), Object.isFrozen(x.seal({ a: 1 })[1]));
say('instance', x.instance_of([], Array), x.instance_of({}, Array), x.instance_of({}, 5), x.instance_of(new Shape(1), Shape));
say('tag', x.tag({}), x.with_properties(null), x.with_properties(Shape.prototype)[1] instanceof Shape);
say('script', x.script('1 + 1'), x.script('throw new TypeError("in script")'), x.script('(')[1] instanceof SyntaxError, x.script(5));

// functions and classes
const [, f, g] = x.function(); say('function', f, g, f.call('me', 1, 2, 3), f(), f.call(null)); say('function new', new f(1)[0], g(1));
say('call', x.call(o, function (...a) { return [this === o, ...a]; }, 1, 'two'), x.call(null, () => { throw 5; }), x.call(null, 5), x.call(undefined, function () { return typeof this; }));
say('new', x.make_new(Shape, 9), x.make_new(Shape, 9)[1] instanceof Shape, x.make_new(() => 1)[1] instanceof TypeError, x.make_new(Date, 5), x.make_new(function () { throw new Error('ctor'); }));
const { Point } = x; const a = new Point(3); say('point', a.x, a.ro, a.add(2) === a, a.x, (a.x = 9, a.x), a instanceof Point, a.constructor === Point, Point.name, Point.length, a, Object.keys(a));
say('names of methods', a.add.name, Point.zero.name, Object.getOwnPropertyDescriptor(Point.prototype, 'x').get.name);
say('point class', Object.getOwnPropertyNames(Point).filter((k) => k !== 'arguments' && k !== 'caller').sort(), Object.getOwnPropertyNames(Point.prototype).sort(), Point.ORIGIN, Point.zero().x, a.version, String(Object.prototype.toString.call(a)));
for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(Point.prototype)).sort()) say('point ' + k, !!d.get, !!d.set, d.writable, d.enumerable, d.configurable);
say('point errors', attempt(() => Point(1)), attempt(() => a.add('x')), attempt(() => Point.prototype.add.call({}, 1)), attempt(() => { 'use strict'; a.ro = 5; })[1] instanceof TypeError, attempt(() => { a.ro = 5; return a.x; }));
class Point3 extends Point { constructor(q, z) { super(q); this.z = z; } sum() { return this.x + this.z; } } const b = new Point3(1, 2); say('subclass', b.sum(), b instanceof Point, b instanceof Point3, b.add(5).sum(), b);
const d = x.define({})[1]; say('define', d, d.f(1), d.acc, Object.keys(d)); say('define again', x.define(d));
say('wraps', x.wrap_twice({}), x.remove_wrap(new Point(1)), x.remove_wrap({}), x.remove_wrap(b));

// exceptions
say('throws', attempt(() => x.throws(0, 'text')), attempt(() => x.throws(0, new Shape(1))), ...[1, 2, 3, 4].map((k) => attempt(() => x.throws(k))), x.throws(9));
say('catches', x.catches(() => { throw new Shape('caught'); }), x.catches(() => 1), attempt(() => x.passes(() => { throw new TypeError('through'); })), x.passes(() => 8));
say('nested', attempt(() => x.passes(() => x.passes(() => { throw 'deep'; }))), x.passes(() => attempt(() => x.passes(() => { throw 'inner'; }))));
say('last error', x.last_error('x'), x.last_error(1)); say('bad', x.bad({}));
let deep = 0; const down = () => { deep++; if (deep * lots > 90000) throw new RangeError('enough'); return x.passes(down); }; say('deep', attempt(down)[1] instanceof RangeError, deep > 500); say('after', x.passes(() => 1));

// bytes
const [, ab, nb, cb] = x.bytes(); say('bytes', ab, nb, cb, String(cb), nb.length, Buffer.isBuffer(cb));
for (const v of [ab, nb, new Uint8Array(ab, 4, 3), new Uint16Array(ab, 2, 3), new DataView(ab, 3, 5), new ArrayBuffer(0), {}, Buffer.alloc(0)]) say('about', x.about_buffer(v), x.about_view(v));
for (let t = 0; t < 11; t++) say('typed ' + t, x.typed(ab, t, 2, 0), x.about_view(x.typed(ab, t, 1, 8)[1]));
say('typed bad', x.typed(ab, 1, 17, 0), x.typed(ab, 5, 1, 1), x.typed(ab, 5, 9, 0), x.typed({}, 1, 1, 0), x.typed(ab, 77, 1, 0));
const u = x.typed(ab, 1, 4, 4)[1]; u[0] = 200; say('views share', new Uint8Array(ab)[4], u.buffer === ab, x.about_buffer(ab), x.view(ab, 4, 4), x.view(ab, 20, 4)); x.view(ab, 4, 4)[1][1][1] = 77; say('buffer shares', new Uint8Array(ab)[5]);
const gone = new ArrayBuffer(8); say('detach', x.detached(gone), x.detach(gone), x.detached(gone), gone.byteLength, x.detach({}));
say('external bytes', x.external_bytes(), x.shared(new ArrayBuffer(1)));

// lifetimes
say('scopes', x.scopes('kept'));
say('refs', x.keep(0, { held: 1 }, 1), x.keep(1, { weak: 1 }, 0), x.kept_value(0), x.kept_count(0, 1), x.kept_count(0, -1), x.kept_count(0, -1), x.kept_count(0, -1));
say('ref to text', x.keep(2, 'text', 1), x.kept_value(2), x.kept_drop(2), x.keep(2, Symbol.for('r'), 1), x.kept_value(2), x.kept_drop(2));
say('external', x.external()[2], x.kind(x.external()[1]), typeof x.external()[1], Object.getPrototypeOf(x.external()[1]));

const turn = () => new Promise((r) => setTimeout(r, 1));
const until = async (f) => { for (let i = 0; i < 300 && !f(); i++) { let junk = []; for (let k = 0; k < 20000 / lots; k++) junk.push({ k, t: 'x' + k }); junk = null; if (globalThis.gc) gc(); await turn(); } return f(); };
const many = (n) => { for (let i = 0; i < n; i++) new Point(i); };

(async () => {
  say('weak goes', await until(() => x.kept_value(1)[1] === 'gone' && x.kept_value(0)[1] === 'gone'), x.kept_drop(0), x.kept_drop(1));
  const before = x.end_count(); (() => { x.external(); x.finalizer({}); x.finalizer([]); })(); say('ends', await until(() => x.end_count() >= before + 3)); say('dropped by a thread', x.drop_elsewhere({})); say('post', x.post(), await until(() => x.end_count() >= before + 13));
  many(100000 / lots); say('wraps end', await until(() => x.counts()[1] < 10)); for (let i = 0; i < 5; i++) { many(100000 / lots); await turn(); } say('wraps stay few', await until(() => x.counts()[1] < 10)); say('still there', a.x);
  x.wrap_many(100000 / lots); say('made in C', await until(() => x.counts()[1] < 10));

  const w = Buffer.alloc(100000); x.start_writing(w); let sum = 0; for (let i = 0; i < 30; i++) { const junk = []; for (let k = 0; k < 20000 / lots; k++) junk.push('t' + k); if (globalThis.gc) gc(); Buffer.alloc(3000000); sum += junk.length * lots; await turn(); }
  const [, w2, same, turns] = x.stop_writing(); say('thread writes', w2 === w, same, w.every((y) => y === turns), sum);

  const [, pr] = x.promise(); const got = pr.then((v) => ['ok', v], (e) => ['no', e]); say('settle', x.settle(true, 5)); say('promise', await got); const [, qr] = x.promise(); const lost = qr.catch((e) => e); say('reject', x.settle(false, new Error('no')), await lost);
  say('work', await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => x.square(n)))); say('work fails', await x.square(1, true).catch((e) => e)); say('work calls', await new Promise((r) => x.square(12, r)));
  await new Promise((r) => { say('cancel', x.cancel((v) => { say('cancelled', v); r(); })); });
  const seen = [[], [], [], []]; await new Promise((r) => { say('threads', x.threads(200, (v) => { seen[v / 1000 | 0].push(v % 1000); }, r)); }); say('threads called', seen.map((s) => s.length === 200 && s.every((v, i) => v === i)));
  let late = 0; await new Promise((r) => x.threads(500, () => { late++; }, r, true)); say('one thread, waiting', late);
  await new Promise((r) => { x.thread_plain((...v) => { say('plain', v); r(); }); }); say('states', x.tsfn_states((v) => say('never', v)));
  const order = []; Promise.resolve().then(() => order.push('job')); say('callback', x.callback({ t: 1 }, function () { order.push('call'); return this.t; })); await turn(); say('order', order);
  const env = x.about_env(); env[4] = env[4].split('/').pop(); say('env', env);
  x.square(7, (v) => say('last', v));              // the program stays for this
})();
