const t = (n, f) => { try { console.log(n, f()); } catch (e) { console.log(n, e.name, e.message); } };
class A extends Array { sum() { return this.reduce((a, b) => a + b, 0); } }
const a = A.from([3, 1, 2]);
for (const [n, f] of Object.entries({ slice: () => a.slice(1), splice: () => A.from([1, 2, 3]).splice(1, 1), concat: () => a.concat([4]), map: () => a.map((x) => x * 2), filter: () => a.filter((x) => x > 1), flat: () => a.flat(), flatMap: () => a.flatMap((x) => [x, x]), of: () => A.of(1, 2), from: () => A.from('ab'), toSorted: () => a.toSorted(), with: () => a.with(0, 9) })) t(n, () => { const r = f(); return [r instanceof A, r.constructor.name, r.length, [...r].join()].join(' '); });
class P extends Array { static get [Symbol.species]() { return Array; } }
t('species', () => P.from([1, 2]).map((x) => x) instanceof P);
class R extends RegExp { exec(s) { const m = super.exec(s); if (m) m[0] = m[0].toUpperCase(); return m; } }
t('match', () => 'abc'.match(new R('b'))[0]); t('match g', () => 'abcb'.match(new R('b', 'g')).join()); t('matchAll', () => [...'abcb'.matchAll(new R('b', 'g'))].map((m) => m[0]).join()); t('replace', () => 'abc'.replace(new R('b'), (m) => `[${m}]`)); t('split', () => 'a-b-c'.split(new R('-')).join('|')); t('test', () => new R('b').test('abc')); t('search', () => 'abc'.search(new R('c')));
t('escape', () => RegExp.escape('a.b*c-d e\n1')); t('escape1', () => RegExp.escape(1));
// new.target whose `prototype` comes from a trap, which calls functions of its own.
{ class A { constructor(x, y) { this.x = x; this.y = y; } } const N = new Proxy(A, { get: (t, k, r) => ((a, b, c) => Reflect.get(t, k, r))(1, 2, 3), construct: (t, a, n) => Reflect.construct(A, a, n) }), a = new N(3, 4); console.log(a.x, a.y, a instanceof A); }
