const T = (n, f) => { let r; try { r = f(); } catch (e) { r = 'threw ' + e.name + ' ' + e.message; } console.log(n, typeof r === 'string' ? r : JSON.stringify(r)); };
T('with', () => { const o = { a: 1, b: 2, f() { return 7; } }; let out = [], z = 5; with (o) { a = 10; z = 6; out.push(a + b, z, f(), typeof q, [1, 2].map(function (x) { return x + b; })); var c = a; with ({ b: 20 }) { out.push(a, b); b++; out.push(b); (() => { b += 5; out.push(b); })(); } } return [out, o.a, o.b, c, z]; });
T('template', () => { const src = "with (obj) { __p += '<b>' + (name) + '</b>'; items.forEach(function (i) { __p += i + ',' + name; }) }"; const f = new Function('obj', "var __p = ''; " + src + ' return __p;'); return f({ name: 'x', items: [1, 2] }); });
T('eval', () => { let x = 3; const y = [eval('x + 1'), eval('x = 9; x * 2'), x, eval('if (true) { 5 } else { 6 }'), eval('var q = 4; q'), eval('(function () { return x })()'), eval('({a: 1})').a, (0, eval)('typeof x'), eval('"use strict"; var zz = 1; zz')]; return y; });
T('eval this', () => (function () { return eval('this.k + arguments.length'); }).call({ k: 5 }, 1, 2));
T('eval require', () => eval('quire'.replace(/^/, 're'))('path').join('a', 'b'));
T('eval global', () => { (0, eval)('var gg1 = 11; function gf1() { return gg1 + 1 }'); return [globalThis.gg1, gf1()]; });
T('eval error', () => { try { eval('var 1x'); } catch (e) { return e.name; } });
T('sloppy this', () => { function f() { return this === globalThis; } function g() { 'use strict'; return this; } function h() { return typeof this; } function k() { return (() => this === globalThis)(); } return [f(), g() === undefined, h.call(5), h.call('s'), k(), f.call(null)]; });
T('frozen', () => { const o = Object.freeze({ a: 1, b: [1] }), p = Object.defineProperty({}, 'x', { value: 1 }); o.a = 2; o.c = 3; p.x = 9; delete o.a; const a = Object.freeze([1, 2]); a[0] = 5; let threw = 0; (function () { 'use strict'; try { o.a = 2; } catch (e) { threw = e.name; } })(); return [o, p.x, a, threw, delete p.x]; });
T('undeclared', () => { undecl1 = 5; const s = (() => { 'use strict'; try { undecl2 = 5; } catch (e) { return e.name + e.message; } })(); return [undecl1, s]; });
T('private', () => { class A { #x = 1; static #n = 0; #m() { return this.#x; } get #g() { return this.#x * 2; } set #g(v) { this.#x = v; } bump() { this.#g = 5; this.#x++; A.#n++; return [this.#m(), this.#g, A.#n, #x in this]; } static has(o) { return #x in o; } read(o) { return o.#x; } } class B { #x = 2; } const a = new A(), k = Object.freeze(new A()); return [a.bump(), k.bump(), Reflect.ownKeys(a), JSON.stringify(a), A.has(new B()), A.has(a), (() => { try { a.read(new B()); } catch (e) { return e.name; } })(), '#x' in a]; });
T('private names', () => { class A { #o\u0061 = 4; static #\u{6F} = 3; get() { return this.#oa + A.#o; } #f = () => this.#oa; name() { return this.#f.name; } } const a = new A(); return [a.get(), a.name()]; });
T('names', () => { let a = (function () { }), b = (0, function () { }), { c = (() => { }) } = {}, [d = (class { })] = [], e = (function () { })(); const o = { f: (async () => { }), g: (1, () => { }) }; return [a.name, b.name, c.name, d.name, e, o.f.name, o.g.name]; });
T('generator args', () => { const log = []; function* g(a = log.push('a'), { b } = { b: log.push('b') }) { log.push('body'); yield a; yield b; } const i = g(); log.push('made'); const r = [...i]; function* t({ x }) { } let e; try { t(); } catch (x) { e = x.name; } const j = g(); const q = j.return(4); return [log, r, e, q, j.next()]; });
(async () => { async function* ag({ x } = {}, y = x + 1) { yield x; yield await y; } const r = []; for await (const v of ag({ x: 1 })) r.push(v); let e; try { ag(null); } catch (x) { e = x.name; } console.log('async generator args', JSON.stringify([r, e])); })();
{ const o = {}
o.f = hoisted
function hoisted() { return 'no semicolon' }
o.g = 5
class Later {}
o.h = o.f()
const g = 1
var fnn = x => x
o.i = 3
console.log(o.f(), o.g, o.h, typeof Later, fnn(o.i)) }
{ const o = { p: { q: 1 }, l: [1, 2] }; let v = 1; /** cast */ (o.p.q) = 5; (o.l)[1] = 7; (o.p.q) += 2; (v) = 3; (v) *= 4; (v)++; (o.p.q)++; (o['l'][0]) = 9; console.log(o, v, (o.p.q) === 8, (v)); }
{ const E = require('events'), util = require('util'); function Old() { E.call(this); } util.inherits(Old, E); const e = new Old(), log = []; const f = (x) => log.push('f' + x); e.on('a', f); e.once('a', (x) => log.push('once' + x)); e.prependListener('a', () => log.push('first')); console.log(e.emit('a', 1), e.emit('a', 2), log, e.listenerCount('a'), e.eventNames(), e.listeners('a')[1] === f); e.off('a', f); console.log(e.listenerCount('a'), e.emit('zip')); try { e.emit('error', new Error('unheard')); } catch (x) { console.log(x.message); } class N extends E { constructor() { super(); this.z = 1; } } console.log(new N().on('q', f).emit('q', 5), log.length); }
{ const t = 'a-b'; let n = 0; for (;;) { if (n++) { n += 5; break } /^[-+*/]$/.test('+') && (n += 10) } if (n) {} /x/g.test('x'); const o = { a: 6 }.a / 2 / 1; const q = [{ valueOf() { return 8 } } / 2 / 1, `${{}}/`]; function z() {} /z/.test(''); console.log(n, o, q, (() => { switch (1) { case 1: { return 7 } } })()) }
