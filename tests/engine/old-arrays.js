// Arrays that have been around for a while get more: numbers, texts, new objects, by push and by index, with memory collected meanwhile.
const log = (...a) => console.log(...a); let junk;
const fill = (n, add) => { const a = []; for (let i = 0; i < n; i++) { add(a, i); if (i % 5000 === 0) junk = Array.from({ length: 3000 }, (_, k) => ({ k, s: 'j' + k })); } return a; };
const kinds = { int: (i) => i, half: (i) => i / 2, nan: () => NaN, text: (i) => 't' + i, same: () => 'same', obj: (i) => ({ i }), list: (i) => [i], big: (i) => BigInt(i) ** 3n, none: (i) => [undefined, null, true, false][i & 3], sym: () => Symbol.iterator, fn: (i) => () => i };
const sum = (v) => { switch (typeof v) { case 'object': return v === null ? 7 : v.i ?? v[0]; case 'function': return v(); case 'bigint': return Number(v % 1000003n); case 'string': return v.length; case 'number': return v === v ? v : 1; case 'symbol': return 3; default: return v ? 5 : 2; } };
for (const k in kinds) { const f = kinds[k], n = k === 'big' ? 20000 : 60000;
  const a = fill(n, (a, i) => a.push(f(i))), b = fill(n, (a, i) => { a[a.length] = f(i); }), c = fill(n, (a, i) => { a[i] = f(i); });
  let s = 0, t = 0, u = 0; for (let i = 0; i < n; i++) { s += sum(a[i]); t += sum(b[i]); u += sum(c[i]); } log(k, a.length, b.length, c.length, s, s === t && t === u); }
{ const a = []; for (let i = 0; i < 300000; i++) a.push(i & 7 ? i : { i }); let s = 0; for (const x of a) s += typeof x === 'object' ? x.i : x; log(a.length, s); }
{ const o = {}, p = { q: 1 }, r = Object.create(p); let n = 0; const miss = (x) => x.nothing; for (let i = 0; i < 3000; i++) { if (miss(o) === undefined) n++; if (miss(r) === undefined) n++; if (miss('text') === undefined) n++; if (miss([]) === undefined) n++; } log(n); p.nothing = 5; log(miss(o), miss(r)); Object.prototype.nothing = 9; log(miss(o), miss(r), miss('text'), miss([]), miss(7)); delete Object.prototype.nothing; log(miss(o), miss(r)); o.nothing = 1; log(miss(o)); }
